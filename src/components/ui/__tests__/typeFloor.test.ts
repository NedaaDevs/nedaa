import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";
import ts from "typescript";

import { BUTTON_FONT_SIZE, buttonLabelFontSize } from "@/components/ui/button/sizing";
import {
  FONT_SIZES,
  ROLE_RATIO,
  SIZE_MAP,
  TYPE_FLOOR,
  resolveFontSize,
  tokenLine,
  type TextSize,
} from "@/components/ui/text/sizing";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { nodesOf } from "@/test-helpers/ast";

const SRC = join(__dirname, "../../..");

/** The smallest in-app text-size preset; the floor has to hold there. */
const SMALLEST_SCALE = Math.min(...Object.values(TEXT_SIZE_MULTIPLIERS));

// The Mushaf reader, its page preview and its share image follow the reader's
// own Quran text size; the debug guides are drawn for developers.
const READER_OWNED = [
  "components/quran/AyahShareCard.tsx",
  "components/quran/ReaderDebugGuides.tsx",
  "components/quran/settings/ThemePreviewCard.tsx",
  "components/quran/sheets/AyahActionSheet.tsx",
];

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const SIZE_PROP = "fontSize";

/** A property's name without quotes, so `"fontSize"` reads as `fontSize`. */
const keyName = (name: ts.PropertyName) =>
  ts.isStringLiteral(name) || ts.isIdentifier(name) ? name.text : name.getText();

/** The value of a `fontSize` prop or style key, if `node` is one. */
const sizeValue = (node: ts.Node): ts.Expression | undefined => {
  if (ts.isJsxAttribute(node) && node.name.getText() === SIZE_PROP) {
    const value = node.initializer;
    if (value && ts.isJsxExpression(value)) return value.expression;
    return value && ts.isStringLiteral(value) ? value : undefined;
  }
  if (ts.isPropertyAssignment(node) && keyName(node.name) === SIZE_PROP) {
    return node.initializer;
  }
  return undefined;
};

/** Every literal the value can evaluate to: both branches of a ternary and
 * both sides of `??`/`||`. Arithmetic and names are computed, so they pass. */
const literalLeaves = (value: ts.Expression): (ts.NumericLiteral | ts.StringLiteral)[] => {
  if (ts.isParenthesizedExpression(value) || ts.isAsExpression(value)) {
    return literalLeaves(value.expression);
  }
  if (ts.isConditionalExpression(value)) {
    return [...literalLeaves(value.whenTrue), ...literalLeaves(value.whenFalse)];
  }
  if (
    ts.isBinaryExpression(value) &&
    (value.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      value.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return [...literalLeaves(value.left), ...literalLeaves(value.right)];
  }
  return ts.isNumericLiteral(value) || ts.isStringLiteral(value) ? [value] : [];
};

type Site = { file: string; line: number; text: string; size: number };

const literalSizes = (name: string, source: string): Site[] => {
  if (!/\bfontSize\b/.test(source)) return [];
  // A .ts file parsed as TSX reads `<T>(…) =>` as JSX and skips the rest.
  const kind = name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const tree = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, kind);
  return nodesOf(tree).flatMap((node) => {
    const value = sizeValue(node);
    if (!value) return [];
    return literalLeaves(value).flatMap((leaf) => {
      const size = resolveFontSize(leaf.text);
      if (size == null) return [];
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart());
      return [{ file: name, line: line + 1, text: node.getText(), size }];
    });
  });
};

const fileSizes = (file: string) => literalSizes(relative(SRC, file), readFileSync(file, "utf8"));

const belowFloor = (sites: Site[]) => sites.filter((site) => site.size < TYPE_FLOOR);

describe("type floor", () => {
  // DESIGN.md's smallest step; the tests below measure against this number.
  it("holds the floor at 11pt", () => {
    expect(TYPE_FLOOR).toBe(11);
  });

  it.each([
    ["a ternary prop", "<Text fontSize={compact ? 9 : 12} />", [9, 12]],
    ["a ternary style key", "const s = { fontSize: cond ? 9 : 12 };", [9, 12]],
    ["a quoted style key", 'const s = { "fontSize": 9 };', [9]],
    ["a token prop", '<Text fontSize="$1" />', [TYPE_FLOOR]],
    ["a fallback", "<Text fontSize={size ?? 10} />", [10]],
    ["a computed size", "<Text fontSize={size * 0.8} />", []],
  ])("reads the literal sizes of %s", (_, source, sizes) => {
    expect(literalSizes("probe.tsx", source).map((site) => site.size)).toEqual(sizes);
  });

  it("reads a .ts file past a generic arrow", () => {
    const source = "const pick = <T>(x: T) => x;\nconst s = { fontSize: 10 };";
    expect(literalSizes("probe.ts", source).map((site) => site.size)).toEqual([10]);
  });

  it.each(Object.keys(SIZE_MAP) as TextSize[])(
    "size %s renders at or above the floor at the smallest text size",
    (size) => {
      expect(tokenLine(SMALLEST_SCALE, size).fontSize).toBeGreaterThanOrEqual(TYPE_FLOOR);
    }
  );

  it.each(Object.keys(BUTTON_FONT_SIZE))(
    "a %s button label renders at or above the floor at the smallest text size",
    (size) => {
      expect(buttonLabelFontSize(size, undefined, SMALLEST_SCALE)).toBeGreaterThanOrEqual(
        TYPE_FLOOR
      );
    }
  );

  it("resolves a token on a button label through the type scale", () => {
    expect(buttonLabelFontSize("sm", "$1", 1)).toBe(TYPE_FLOOR);
  });

  it.each(Object.entries(FONT_SIZES))("token %s sits at or above the floor", (_, values) => {
    expect(values.fontSize).toBeGreaterThanOrEqual(TYPE_FLOOR);
  });

  it("sets no literal font size below the floor outside the reader", () => {
    const sites = sourceFiles(SRC)
      .filter((file) => !READER_OWNED.includes(relative(SRC, file)))
      .flatMap(fileSizes);

    expect(belowFloor(sites).map(({ file, line, text }) => `${file}:${line} ${text}`)).toEqual([]);
  });

  // An exempt file that sets no small type leaves the list.
  it.each(READER_OWNED)("%s still sets reader-owned type below the floor", (file) => {
    expect(belowFloor(fileSizes(join(SRC, file))).length).toBeGreaterThan(0);
  });
});

describe("size table line boxes", () => {
  // Arabic body text needs 1.5 or looser and display text 1.3 (DESIGN.md).
  it.each(Object.entries(FONT_SIZES))("%s never sets tighter than display text", (_, v) => {
    expect(v.lineHeight / v.fontSize).toBeGreaterThanOrEqual(ROLE_RATIO.display - 0.01);
  });

  it("sets body sizes at the body ratio", () => {
    expect(FONT_SIZES[SIZE_MAP.lg].lineHeight).toBe(Math.round(16 * ROLE_RATIO.body));
  });
});

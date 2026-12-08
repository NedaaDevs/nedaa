import {
  FONT_SCALE,
  FONT_SIZES,
  ROLE_RATIO,
  SIZE_MAP,
  resolveTextSizing,
  roleLineHeight,
  sizeValuesOf,
  tokenLine,
  type TextRole,
  type TextSize as TextSizeName,
} from "@/components/ui/text/sizing";
import { readFileSync } from "fs";
import { join } from "path";

import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize } from "@/enums/app";

const MD = sizeValuesOf("md"); // the size="md" table entry

describe("resolveTextSizing", () => {
  test("token size at the default preset is unchanged", () => {
    expect(resolveTextSizing(1, undefined, MD)).toEqual(MD);
  });

  test("token size at max scales the font and its line box together", () => {
    const m = TEXT_SIZE_MULTIPLIERS[TextSize.MAX];
    expect(resolveTextSizing(m, undefined, MD)).toEqual({
      fontSize: MD.fontSize * m,
      lineHeight: MD.lineHeight * m,
    });
  });

  test("explicit numeric fontSize scales; line box follows the font", () => {
    const m = TEXT_SIZE_MULTIPLIERS[TextSize.LARGE];
    expect(resolveTextSizing(m, 20, MD)).toEqual({ fontSize: 23, lineHeight: undefined });
  });

  test("explicit token fontSize resolves through the table, then scales", () => {
    const m = TEXT_SIZE_MULTIPLIERS[TextSize.XLARGE];
    // $5 = 18px in the font table
    expect(resolveTextSizing(m, "$5", MD).fontSize).toBeCloseTo(23.4);
  });

  test("unresolvable fontSize yields undefined, not NaN", () => {
    expect(resolveTextSizing(1.5, "$99", MD)).toEqual({
      fontSize: undefined,
      lineHeight: undefined,
    });
  });

  test("preserves the Arabic dua line height at every text-size preset", () => {
    const dua = { fontSize: 20, lineHeight: 28 };
    for (const m of Object.values(TEXT_SIZE_MULTIPLIERS)) {
      expect(resolveTextSizing(m, undefined, dua, 42)).toEqual({
        fontSize: 20 * m,
        lineHeight: 42 * m,
      });
    }
  });

  test("scales explicit lineHeight alongside explicit fontSize", () => {
    expect(resolveTextSizing(1.5, 20, MD, 36)).toEqual({ fontSize: 30, lineHeight: 54 });
  });

  test("resolves line-height tokens from the line-height table", () => {
    expect(resolveTextSizing(1.5, undefined, MD, "$5").lineHeight).toBe(
      FONT_SIZES.$5.lineHeight * 1.5
    );
  });
});

describe("explicit lineHeight", () => {
  test("an explicit line box wins over the size table, and scales", () => {
    const m = TEXT_SIZE_MULTIPLIERS[TextSize.LARGE];

    expect(resolveTextSizing(m, undefined, MD, 30)).toEqual({
      fontSize: MD.fontSize * m,
      lineHeight: 30 * m,
    });
  });

  test("an explicit line box survives an explicit fontSize", () => {
    expect(resolveTextSizing(1, 20, MD, 28)).toEqual({ fontSize: 20, lineHeight: 28 });
  });

  test("an unresolvable line box falls back to the size table", () => {
    expect(resolveTextSizing(1, undefined, MD, "$99")).toEqual(MD);
  });
});

describe("typographic roles", () => {
  test("each role states a ratio that clears the Arabic floor", () => {
    for (const ratio of Object.values(ROLE_RATIO)) {
      expect(ratio).toBeGreaterThanOrEqual(1.3);
    }
  });

  test("a role derives the line box from the font size", () => {
    expect(roleLineHeight("display", 48)).toBe(62);
    expect(roleLineHeight("body", 16)).toBe(26);
  });

  // A line box under 1.3 clips Arabic diacritics; the table already holds it.
  test("display matches the line box the size table gives large type", () => {
    expect(roleLineHeight("display", 48)).toBe(FONT_SIZES.$10.lineHeight);
  });

  test("no role leaves the size table alone", () => {
    expect(roleLineHeight(undefined, 48)).toBeUndefined();
  });
});

describe("token line heights", () => {
  // A token must read the line-height column, not the font-size one.
  test("a line-height token resolves to the box the table declares", () => {
    expect(resolveTextSizing(1, undefined, MD, "$4")).toEqual({
      fontSize: MD.fontSize,
      lineHeight: FONT_SIZES.$4.lineHeight,
    });
  });

  test("an unknown line-height token falls back to the size table", () => {
    expect(resolveTextSizing(1, undefined, MD, "$99")).toEqual(MD);
  });
});

describe("type steps 13/15/22/26/32/40", () => {
  const STEPS = {
    "$10.5": { fontSize: 40, lineHeight: 52 },
    "$8.5": { fontSize: 32, lineHeight: 42 },
    "$7.5": { fontSize: 26, lineHeight: 34 },
    "$6.5": { fontSize: 22, lineHeight: 31 },
    "$3.75": { fontSize: 15, lineHeight: 24 },
    "$2.75": { fontSize: 13, lineHeight: 20 },
  } as const;

  it.each(Object.entries(STEPS))("%s is %j", (step, values) => {
    expect(FONT_SIZES[step]).toEqual(values);
  });

  it.each([
    ["display", "$10.5"],
    ["figure", "$8.5"],
    ["heading", "$7.5"],
    ["headline", "$6.5"],
    ["label", "$3.75"],
    ["helper", "$2.75"],
  ] as const)("size %s maps to %s", (name, step) => {
    expect(SIZE_MAP[name]).toBe(step);
  });

  // Importing tamagui.config.ts runs createTamagui(), so its source is read.
  describe.each(["latinFont", "arabicFont"])("%s", (font) => {
    const fontSource = (): string => {
      const source = readFileSync(join(__dirname, "../../../tamagui.config.ts"), "utf8");
      const block = source.match(
        new RegExp(`const ${font} = createFont\\(\\{([\\s\\S]*?)\\n\\}\\);`)
      );
      if (!block) throw new Error(`${font} not found`);
      return block[1];
    };

    // The entries of a `size:`/`lineHeight:` body, so an override appended
    // after the spread shows up.
    const entriesOf = (key: "size" | "lineHeight"): string[] => {
      const body = fontSource().match(new RegExp(`\\n  ${key}: \\{([^}]*)\\},`));
      if (!body) throw new Error(`${key} not found`);
      return body[1]
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);
    };

    it.each(["size", "lineHeight"] as const)("takes %s from the shared table only", (key) => {
      expect(entriesOf(key)).toEqual([`...FONT_SCALE.${key}`, `true: FONT_SCALE.${key}[4]`]);
    });
  });

  it("keys the shared table for createFont at every step", () => {
    const lineHeights: Record<string, number | undefined> = FONT_SCALE.lineHeight;
    for (const [key, fontSize] of Object.entries(FONT_SCALE.size)) {
      expect([key, fontSize, lineHeights[key]]).toEqual([
        key,
        FONT_SIZES[`$${key}`].fontSize,
        FONT_SIZES[`$${key}`].lineHeight,
      ]);
    }
    expect(Object.keys(FONT_SCALE.size)).toHaveLength(Object.keys(FONT_SIZES).length);
  });
});

describe("title role", () => {
  test("opens to 1.3 above 24pt", () => {
    expect(roleLineHeight("title", 30)).toBe(39);
  });

  test("stays at 1.4 at 24pt and below", () => {
    expect(roleLineHeight("title", 24)).toBe(34);
    expect(roleLineHeight("title", 16)).toBe(22);
  });

  test("titleLoose keeps 1.4 at every size", () => {
    expect(roleLineHeight("titleLoose", 30)).toBe(42);
    expect(roleLineHeight("titleLoose", 36)).toBe(50);
  });

  test("display holds 1.3 at the 40pt step", () => {
    expect(roleLineHeight("display", 40)).toBe(52);
  });
});

describe("tokenLine", () => {
  const SIZES = Object.keys(SIZE_MAP) as TextSizeName[];
  const ROLES = [undefined, ...(Object.keys(ROLE_RATIO) as TextRole[])];

  // Text sizes token text through resolveTextSizing; tokenLine must agree.
  it.each(Object.values(TEXT_SIZE_MULTIPLIERS))(
    "matches resolveTextSizing for token text at %p",
    (m) => {
      for (const size of SIZES) {
        const values = sizeValuesOf(size);
        for (const role of ROLES) {
          expect(tokenLine(m, size, role)).toEqual(
            resolveTextSizing(m, undefined, values, roleLineHeight(role, values.fontSize))
          );
        }
      }
    }
  );
});

describe("sizeValuesOf", () => {
  test("an unknown size takes md's row", () => {
    expect(sizeValuesOf("unknown" as TextSizeName)).toBe(FONT_SIZES[SIZE_MAP.md]);
  });
});

describe("vowelled line box", () => {
  const SIZES = [...new Set(Object.values(FONT_SIZES).map(({ fontSize }) => fontSize))];

  test.each(SIZES)("clears 1.8 at %ipt once rounded", (fontSize) => {
    expect(roleLineHeight("vowelled", fontSize)! / fontSize).toBeGreaterThanOrEqual(1.8);
  });
});

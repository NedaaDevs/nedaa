import { readFileSync } from "fs";
import { join } from "path";
import ts from "typescript";

import { leaves, nodesOf, parseTsx } from "@/test-helpers/ast";
import { appSourceFiles, REPO_ROOT } from "@/test-helpers/routeTree";

import config from "../../../../tamagui.config";

const SRC_PREFIX = "src/";
const UI_DIR = "components/ui/";

/** The size scale a `$token` size prop resolves through. */
const SIZE_TOKENS: Record<string, number> = Object.fromEntries(
  Object.entries(config.tokens.size).map(([key, token]) => [key, Number(token.val)])
);

/** Every spelling of a control's own width or height. */
const BOX_PROPS = new Set([
  "width",
  "height",
  "w",
  "h",
  "size",
  "minWidth",
  "minHeight",
  "minW",
  "minH",
]);

/** A `flex` control may zero these: its row gives it its width. */
const FLEX_WIDTH_PROPS = new Set(["minWidth", "minW"]);
const FLEX_PROPS = new Set(["flex", "flexGrow"]);

const PRESS_HANDLERS = new Set(["onPress", "onLongPress"]);
/** Elements that draw their own box; any other component hands it on. */
const HOSTS = /^(View|XStack|YStack|ZStack|HStack|VStack|Stack|Text|Pressable|Touchable\w*)$/;
const UI_PRESSABLE_MODULE = "@/components/ui/pressable";
/** Height spellings that prove a box reaches the floor. */
const HEIGHT_PROPS = new Set(["height", "h", "size", "minHeight", "minH"]);
/** Fixed sizes a ui/Pressable's base `minWidth`/`minHeight` floor outgrows. */
const FIXED_SIZE_PROPS = new Set(["width", "height", "w", "h", "size"]);
/** Props that give a drawn mark's box. */
const MARK_PROPS = new Set(["size", "width", "height"]);
const FONT_SIZE = "fontSize";
const HELPER = {
  PAD: "touchPad",
  BOX: "touchBox",
  FLOOR: "touchFloor",
} as const;
const HELPERS = new Set<string>(Object.values(HELPER));
const RN_MODULE = "react-native";
const RN_PRESS = /^(Pressable|Touchable\w*)$/;

// Reader page and chrome files: their layout changes only with a device test.
// Each entry names the control under the floor it holds.
const READER_OWNED: Record<string, string> = {
  "app/(tabs)/quran.tsx": "chrome bar slots sized by the bar; no floor in source",
  "components/quran/AutoScrollControl.tsx": "auto-scroll pill: 40 pt speed buttons",
  "components/quran/AyahText.tsx": "words inside running verse text",
  "components/quran/DarkOfferBanner.tsx": "reader banner: 13 pt text actions",
  "components/quran/DownloadBanner.tsx": "reader banner: 14 pt close icon on hitSlop",
  "components/quran/HighlightLegend.tsx": "reader legend: colour chips about 26 pt",
  "components/quran/QuranPage.tsx": "page tap zones sized by the page",
  "components/quran/QuranSearchOverlay.tsx": "search overlay: 36 pt icons",
  "components/quran/QuranSettingsSheet.tsx": "reader sheet: 32 pt round close on hitSlop",
  "components/quran/ReaderAudioControl.tsx": "audio bar: 30 pt reciter row, 36 pt icons",
  "components/quran/ReaderLibraryDrawer.tsx": "reader drawer: 36 pt icons",
  "components/quran/TextPage.tsx": "surah header sized by its frame",
  "components/quran/engine/EnginePageMarginTap.tsx":
    "page head and number bands; the page is the control, not them",
  "components/quran/settings/SettingsControls.tsx":
    "32 pt Stepper, drawn only in ReaderOptionsSection's reader layout",
  "components/quran/sheets/AyahActionSheet.tsx": "ayah sheet: 36 and 40 pt icons",
  "components/quran/sheets/AyahSubView.tsx": "ayah sub-view: 32 pt rows",
  "components/quran/sheets/BookmarkPanel.tsx": "ayah sheet: move-confirm buttons",
  "components/quran/sheets/Chip.tsx": "ayah sheet: 36 pt colour chips",
  "components/quran/sheets/MutashabihatNote.tsx": "11 pt text link on hitSlop",
  "components/quran/sheets/MutashabihatView.tsx": "ayah sheet rows padded $3",
};

// Quran screens whose RN Pressables keep their look, each box at the floor by
// its own size or `touchPad`. ui/Pressable would add its pressed dim.
const RN_PRESS_KEPT = [
  "app/quran-browse.tsx",
  "app/quran-highlights.tsx",
  "app/quran-library.tsx",
  "components/quran/DownloadProgressScreen.tsx",
  "components/quran/FontSizeControls.tsx",
  "components/quran/QuranDbGate.tsx",
  "components/quran/TextModeCard.tsx",
  "components/quran/MushafPreviewModal.tsx",
  "components/quran/VersionCard.tsx",
  "components/quran/VersionSelectionScreen.tsx",
  "components/quran/library/BookmarksTab.tsx",
  "components/quran/library/GuideTab.tsx",
  "components/quran/library/HighlightsTab.tsx",
  "components/quran/library/ReminderRow.tsx",
  "components/quran/settings/LibraryRow.tsx",
  "components/quran/settings/MushafSection.tsx",
  "components/quran/settings/ThemePreviewCard.tsx",
  "components/quran/sheets/QuranIntroSheet.tsx",
  "components/quran/sheets/ReminderTimeSheetBody.tsx",
];

type Finding = { file: string; line: number; text: string };

const attrName = (attr: ts.JsxAttribute) => attr.name.getText();

/** Every number a size value can take, through tokens, consts and branches. */
const sizesOf = (
  value: ts.Expression | undefined,
  consts: Map<string, ts.Expression>,
  depth = 0
): number[] => {
  if (!value || depth > 8) return [];
  return leaves(value).flatMap((leaf) => {
    if (ts.isNumericLiteral(leaf)) return [Number(leaf.text)];
    if (ts.isStringLiteral(leaf)) {
      const token = leaf.text.startsWith("$") ? SIZE_TOKENS[leaf.text.slice(1)] : undefined;
      return token === undefined ? [] : [token];
    }
    if (ts.isIdentifier(leaf)) {
      const declared = consts.get(leaf.text);
      return declared ? sizesOf(declared, consts, depth + 1) : [];
    }
    return [];
  });
};

/** Every number a size can take, or null when one of its values is unreadable. */
const readSizes = (
  value: ts.Expression | undefined,
  consts: Map<string, ts.Expression>,
  depth = 0
): number[] | null => {
  if (!value || depth > 8) return null;
  const sizes: number[] = [];
  for (const leaf of leaves(value)) {
    const declared = ts.isIdentifier(leaf) ? consts.get(leaf.text) : undefined;
    const token =
      ts.isStringLiteral(leaf) && leaf.text.startsWith("$")
        ? SIZE_TOKENS[leaf.text.slice(1)]
        : undefined;
    const found = ts.isNumericLiteral(leaf)
      ? [Number(leaf.text)]
      : token !== undefined
        ? [token]
        : declared
          ? readSizes(declared, consts, depth + 1)
          : null;
    if (!found) return null;
    sizes.push(...found);
  }
  return sizes;
};

/** The minimum width and height ui/Pressable's base frame sets, in points. */
const PRESSABLE_MINS = (() => {
  const source = readFileSync(join(REPO_ROOT, "src/components/ui/pressable/index.tsx"), "utf8");
  const base = nodesOf(parseTsx(source))
    .filter(ts.isCallExpression)
    .find((call) => call.expression.getText() === "styled")?.arguments[1];
  const props =
    base && ts.isObjectLiteralExpression(base)
      ? base.properties.filter(ts.isPropertyAssignment)
      : [];
  const min = (name: string) =>
    sizesOf(props.find((prop) => prop.name.getText() === name)?.initializer, new Map());
  return [...min("minWidth"), ...min("minHeight")];
})();

/** The touch floor: the minimum ui/Pressable holds every box to. */
const FLOOR = Math.min(...PRESSABLE_MINS);

/** `StyleSheet.create({ ... })`'s object, or undefined for any other value. */
const styleSheetOf = (value: ts.Expression) =>
  ts.isCallExpression(value) &&
  value.expression.getText() === "StyleSheet.create" &&
  value.arguments[0] &&
  ts.isObjectLiteralExpression(value.arguments[0])
    ? value.arguments[0]
    : undefined;

/** Each const's value, and each StyleSheet member's under `sheet.member`. */
const constsOf = (file: ts.SourceFile) => {
  const consts = new Map<string, ts.Expression>();
  for (const node of nodesOf(file)) {
    if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || !node.initializer) {
      continue;
    }
    consts.set(node.name.text, node.initializer);
    for (const member of styleSheetOf(node.initializer)?.properties ?? []) {
      if (ts.isPropertyAssignment(member)) {
        consts.set(`${node.name.text}.${member.name.getText()}`, member.initializer);
      }
    }
  }
  return consts;
};

/** The names an import binds, leaving out those only a type uses. */
const valueImports = (node: ts.ImportDeclaration) => {
  const clause = node.importClause;
  const bindings = clause?.namedBindings;
  if (
    !clause ||
    clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
    !bindings ||
    !ts.isNamedImports(bindings)
  )
    return [];
  return bindings.elements.filter((element) => !element.isTypeOnly);
};

/** The react-native press components a file names, by import or namespace. */
const reactNativePress = (file: ts.SourceFile) => {
  const named = new Set<string>();
  const spaces = new Set<string>();
  for (const node of nodesOf(file)) {
    if (!ts.isImportDeclaration(node)) continue;
    if (!ts.isStringLiteral(node.moduleSpecifier) || node.moduleSpecifier.text !== RN_MODULE)
      continue;
    const clause = node.importClause;
    if (!clause || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
    if (clause.name) spaces.add(clause.name.text);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) spaces.add(bindings.name.text);
    for (const element of valueImports(node)) {
      if (RN_PRESS.test((element.propertyName ?? element.name).text)) named.add(element.name.text);
    }
  }
  const has = (tag: string) => {
    const [space, member, ...rest] = tag.split(".");
    if (member === undefined) return named.has(space);
    return rest.length === 0 && spaces.has(space) && RN_PRESS.test(member);
  };
  const used = nodesOf(file)
    .filter(ts.isPropertyAccessExpression)
    .map((node) => node.getText())
    .filter(has);
  return { has, names: [...named, ...new Set(used)] };
};

/** React Native's full-cover style, spelled out so its edges can be read. */
const ABSOLUTE_FILL = nodesOf(
  parseTsx('({ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 })')
).find(ts.isObjectLiteralExpression)!;
const ABSOLUTE_FILL_NAMES = new Set(["StyleSheet.absoluteFill", "StyleSheet.absoluteFillObject"]);

/** The `{ key: value }` pairs a `style` prop sets, arrays and sheets included. */
const inlineStyle = (
  attr: ts.JsxAttribute,
  consts: Map<string, ts.Expression>
): ts.PropertyAssignment[] => {
  const value =
    attr.initializer && ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : null;
  if (!value) return [];
  const pairsOf = (node: ts.Expression): ts.PropertyAssignment[] => {
    if (ABSOLUTE_FILL_NAMES.has(node.getText())) return pairsOf(ABSOLUTE_FILL);
    const resolved = ts.isPropertyAccessExpression(node) ? consts.get(node.getText()) : node;
    if (!resolved || !ts.isObjectLiteralExpression(resolved)) return [];
    return resolved.properties.flatMap((property) => {
      if (ts.isPropertyAssignment(property)) return [property];
      return ts.isSpreadAssignment(property) ? pairsOf(property.expression) : [];
    });
  };
  return (ts.isArrayLiteralExpression(value) ? [...value.elements] : [value]).flatMap(pairsOf);
};

/** Each `[prop, value]` an element sets, its style's keys spread in. */
const stylePairs = (
  attrs: ts.JsxAttributes,
  consts: Map<string, ts.Expression>
): [string, ts.Expression | undefined][] =>
  attrs.properties.filter(ts.isJsxAttribute).flatMap((attr) => {
    if (attrName(attr) === "style") {
      return inlineStyle(attr, consts).map((p): [string, ts.Expression] => [
        p.name.getText(),
        p.initializer,
      ]);
    }
    const init = attr.initializer;
    const value = init && ts.isJsxExpression(init) ? init.expression : init;
    return [[attrName(attr), value]];
  });

/** Whether a style pins a box to all four edges of its parent, as a scrim does. */
const fillsParent = (pairs: [string, ts.Expression | undefined][]) => {
  const set = new Map(pairs.map(([prop, value]) => [prop, value?.getText()]));
  return (
    set.get("position") === '"absolute"' &&
    ["top", "bottom", "left", "right"].every((edge) => set.get(edge) === "0")
  );
};

/** The local names of ui/Pressable in a file. */
const uiPressablesOf = (file: ts.SourceFile) =>
  [...importsFrom(file, UI_PRESSABLE_MODULE)]
    .filter(([, exported]) => exported === "Pressable")
    .map(([local]) => local);

/** Every control in a file that sets its own box below the floor. */
const smallTargets = (name: string, file: ts.SourceFile): Finding[] => {
  const consts = constsOf(file);
  const rnPress = reactNativePress(file);
  const uiPressable = uiPressablesOf(file);
  return nodesOf(file).flatMap((node) => {
    if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return [];
    const tag = node.tagName.getText();
    const names = new Set(node.attributes.properties.filter(ts.isJsxAttribute).map(attrName));
    const interactive = rnPress.has(tag) || [...PRESS_HANDLERS].some((h) => names.has(h));
    if (!interactive) return [];
    const flexes = [...FLEX_PROPS].some((prop) => names.has(prop));
    // ui/Pressable's base floor outgrows a fixed size; only a min overrides it.
    const floored = uiPressable.includes(tag);
    const small = stylePairs(node.attributes, consts).some(
      ([prop, value]) =>
        BOX_PROPS.has(prop) &&
        !(floored && FIXED_SIZE_PROPS.has(prop)) &&
        !(flexes && FLEX_WIDTH_PROPS.has(prop)) &&
        sizesOf(value, consts).some((size) => size < FLOOR)
    );
    if (!small) return [];
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());
    return [{ file: name, line: line + 1, text: tag }];
  });
};

/** The local names a file imports from a module, keyed to their exported name. */
const importsFrom = (file: ts.SourceFile, module: string) =>
  new Map(
    nodesOf(file).flatMap((node) => {
      if (!ts.isImportDeclaration(node)) return [];
      const spec = node.moduleSpecifier;
      if (!ts.isStringLiteral(spec) || spec.text !== module) return [];
      return valueImports(node).map((el): [string, string] => [
        el.name.text,
        (el.propertyName ?? el.name).text,
      ]);
    })
  );

/** A call to one of the touchPad helpers. */
const isHelperCall = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  HELPERS.has(node.expression.text);

/** One step of an element's style, in the order it applies. */
type Step = { key: string } | { call: ts.CallExpression } | { opaque: string };
const MAX_ROUTES = 64;
const EMPTY = new Set(["undefined", "null", "false"]);
/** Keys that undo each helper's box when set after it. */
const OVERRIDES: Record<string, RegExp> = {
  [HELPER.PAD]: /^(padding|margin|width|height|maxWidth|maxHeight|w|h|size)/,
  [HELPER.BOX]: /^(margin|width|height|maxWidth|maxHeight|w|h|size)/,
  [HELPER.FLOOR]: /^(minWidth|minHeight|maxWidth|maxHeight|minW|minH)$/,
};

/** Every order of steps that runs in turn through each part's own routes. */
const chain = (parts: Step[][][]): Step[][] =>
  parts.reduce<Step[][]>(
    (routes, part) => routes.flatMap((route) => part.map((next) => [...route, ...next])),
    [[]]
  );

/** Each way a style value can apply, one route per branch, as its steps. */
const routesOf = (node: ts.Expression, consts: Map<string, ts.Expression>): Step[][] => {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
    return routesOf(node.expression, consts);
  }
  if (isHelperCall(node)) return [[{ call: node }]];
  if (EMPTY.has(node.getText())) return [[]];
  if (ABSOLUTE_FILL_NAMES.has(node.getText())) return routesOf(ABSOLUTE_FILL, consts);
  if (ts.isConditionalExpression(node)) {
    return [...routesOf(node.whenTrue, consts), ...routesOf(node.whenFalse, consts)];
  }
  const sheet = ts.isPropertyAccessExpression(node) ? consts.get(node.getText()) : undefined;
  if (sheet) return routesOf(sheet, consts);
  const parts = ts.isArrayLiteralExpression(node)
    ? node.elements.map((element) => routesOf(element, consts))
    : ts.isObjectLiteralExpression(node)
      ? node.properties.map((property) =>
          ts.isSpreadAssignment(property)
            ? routesOf(property.expression, consts)
            : [[{ key: property.name?.getText() ?? "" }]]
        )
      : null;
  const routes = parts ? chain(parts) : [];
  return parts && routes.length <= MAX_ROUTES ? routes : [[{ opaque: node.getText() }]];
};

/** Each way an element's props and style can apply, in source order. */
const elementRoutes = (attrs: ts.JsxAttributes, consts: Map<string, ts.Expression>) =>
  chain(
    attrs.properties.map((attr) => {
      if (ts.isJsxSpreadAttribute(attr)) return routesOf(attr.expression, consts);
      const init = attr.initializer;
      const value = init && ts.isJsxExpression(init) ? init.expression : undefined;
      if (attrName(attr) === "style" && value) return routesOf(value, consts);
      return [[{ key: attrName(attr) }]];
    })
  );

/** Every size the props named `props` take inside an element, null if one is unreadable. */
const marksInside = (element: ts.Node, consts: Map<string, ts.Expression>, props: Set<string>) =>
  nodesOf(element).flatMap((node) => {
    if (!ts.isJsxAttribute(node) || !props.has(attrName(node))) return [];
    const init = node.initializer;
    const value = init && ts.isJsxExpression(init) ? init.expression : init;
    return [readSizes(value, consts)];
  });

/** Why a helper's argument is not the box of the marks it wraps, if it is not. */
const misfit = (
  call: ts.CallExpression,
  element: ts.Node,
  consts: Map<string, ts.Expression>
): string | undefined => {
  const helper = call.expression.getText();
  if (helper === HELPER.FLOOR) return undefined;
  // A font size is not a box: text needs touchFloor, which grows in layout.
  if (marksInside(element, consts, new Set([FONT_SIZE])).length > 0) return "wraps text";
  const arg = readSizes(call.arguments[0], consts);
  if (!arg) return "takes a size it cannot read";
  const found = marksInside(element, consts, MARK_PROPS);
  if (found.length === 0) return "wraps no sized mark";
  if (found.some((sizes) => !sizes)) return "wraps a mark it cannot read";
  const marks = found.flatMap((sizes) => sizes ?? []);
  // Every value the argument can take must fit: touchPad names the largest
  // mark, which holds any smaller one beside it; touchBox holds every mark.
  const fits =
    helper === HELPER.PAD
      ? arg.every((drawn) => drawn === Math.max(...marks))
      : arg.every((drawn) => marks.every((mark) => mark <= drawn));
  return fits ? undefined : "misfits its marks";
};

/** Why an element's helpers do not hold its box at the floor, if they do not. */
const helperFault = (
  attrs: ts.JsxAttributes,
  element: ts.Node,
  consts: Map<string, ts.Expression>
): string | undefined => {
  const calls = nodesOf(attrs).filter(isHelperCall);
  const routes = elementRoutes(attrs, consts);
  const placed = new Set(routes.flat().flatMap((step) => ("call" in step ? [step.call] : [])));
  const loose = calls.find((call) => !placed.has(call));
  if (loose) return `places ${loose.expression.getText()} outside its style`;
  for (const route of routes) {
    if (!route.some((step) => "call" in step)) return "holds the floor on one branch only";
    const undone = route.some(
      (step, at) =>
        "call" in step &&
        route
          .slice(at + 1)
          .some(
            (later) =>
              "opaque" in later ||
              ("key" in later && OVERRIDES[step.call.expression.getText()].test(later.key))
          )
    );
    if (undone) return "sets its box after its helper";
  }
  for (const call of calls) {
    const why = misfit(call, element, consts);
    if (why) return `${call.expression.getText()} ${why}`;
  }
  return undefined;
};

/** Width spellings a box sets; a flex box's row may zero its min. */
const WIDTH_PROPS = new Set(["width", "w", "minWidth", "minW"]);

/**
 * Every press box that does not show it reaches the floor: by ui/Pressable,
 * by its own height, or by a touchPad helper whose argument fits its marks.
 */
const unprovenTargets = (name: string, file: ts.SourceFile): Finding[] => {
  const consts = constsOf(file);
  const rnPress = reactNativePress(file);
  const uiPressable = uiPressablesOf(file);
  return nodesOf(file).flatMap((node) => {
    if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return [];
    const tag = node.tagName.getText();
    const names = new Set(node.attributes.properties.filter(ts.isJsxAttribute).map(attrName));
    const interactive = rnPress.has(tag) || [...PRESS_HANDLERS].some((h) => names.has(h));
    if (!interactive || uiPressable.includes(tag)) return [];
    if (!HOSTS.test(tag) && !rnPress.has(tag)) return [];
    const at = (text: string) => {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart());
      return [{ file: name, line: line + 1, text }];
    };
    const element = ts.isJsxOpeningElement(node) ? node.parent : node;
    if (nodesOf(node.attributes).some(isHelperCall)) {
      const fault = helperFault(node.attributes, element, consts);
      return fault ? at(`${tag} ${fault}`) : [];
    }
    const pairs = stylePairs(node.attributes, consts);
    if (fillsParent(pairs)) return [];
    const floored = (sizes: number[] | null) => !!sizes && sizes.every((size) => size >= FLOOR);
    const tall = pairs.some(
      ([prop, value]) => HEIGHT_PROPS.has(prop) && floored(readSizes(value, consts))
    );
    const flexes = pairs.some(([prop]) => FLEX_PROPS.has(prop));
    const narrow = pairs.some(
      ([prop, value]) =>
        WIDTH_PROPS.has(prop) &&
        !(flexes && FLEX_WIDTH_PROPS.has(prop)) &&
        !floored(readSizes(value, consts))
    );
    if (narrow) return at(`${tag} sets a width under the floor`);
    return tall ? [] : at(`${tag} shows no floor`);
  });
};

/** Every react-native press component a file imports. */
const rnPressables = (name: string, file: ts.SourceFile): Finding[] =>
  reactNativePress(file).names.map((text) => ({ file: name, line: 0, text }));

const label = ({ file, line, text }: Finding) =>
  line > 0 ? `${file}:${line} <${text}>` : `${file} imports ${text}`;

// Paths run from src/ with "/" on every OS, as the exemption keys do.
const tree = appSourceFiles()
  .filter((path) => path.endsWith(".tsx"))
  .map((path) => ({
    name: path.slice(SRC_PREFIX.length),
    file: parseTsx(readFileSync(join(REPO_ROOT, path), "utf8")),
  }));
const outsideUi = tree.filter(({ name }) => !name.startsWith(UI_DIR));

describe("touch targets", () => {
  it("reads the floor from the token ui/Pressable sets", () => {
    expect(PRESSABLE_MINS).toEqual([SIZE_TOKENS.target, SIZE_TOKENS.target]);
    expect(FLOOR).toBe(44);
  });

  it.each([
    ["<Pressable onPress={f} width={36} />", true],
    ['<XStack onPress={f} height="$9" />', true],
    ["<View onLongPress={f} style={{ width: 32 }} />", true],
    ["<View onPress={f} style={[base, { minHeight: 30 }]} />", true],
    ["const SIDE = 40; <Pressable onPress={f} w={SIDE} />", true],
    ["<Pressable onPress={f} size={big ? 48 : 36} />", true],
    ['import { Pressable } from "react-native"; <Pressable width={20} />', true],
    ['import { TouchableOpacity as T } from "react-native"; <T style={{ height: 9 }} />', true],
    [
      `import { Pressable } from "${UI_PRESSABLE_MODULE}"; <Pressable onPress={f} width={36} />`,
      false,
    ],
    [
      `import { Pressable } from "${UI_PRESSABLE_MODULE}"; <Pressable onPress={f} minHeight={30} />`,
      true,
    ],
    ["<Pressable onPress={f} width={44} />", false],
    ['<Pressable onPress={f} minHeight="$target" />', false],
    ["<Pressable onPress={f} flex={1} minWidth={0} />", false],
    ["<Pressable onPress={f} minWidth={0} />", true],
    ["<Pressable onPress={f} width={size} />", false],
    ['import * as RN from "react-native"; <RN.Pressable width={20} />', true],
    ["<Icon width={12} />", false],
  ])("%s is under the floor: %s", (source, expected) => {
    expect(smallTargets("probe.tsx", parseTsx(source)).length > 0).toBe(expected);
  });

  it.each([
    ["<Pressable onPress={f}><X size={16} /></Pressable>", true],
    [
      `import { Pressable } from "${UI_PRESSABLE_MODULE}"; <Pressable onPress={f}><X /></Pressable>`,
      false,
    ],
    ["<Pressable onPress={f} style={touchPad(16)}><X size={16} /></Pressable>", false],
    ["<Pressable onPress={f} style={touchPad(16)}><X size={24} /></Pressable>", true],
    ["const S = 18; <Pressable onPress={f} style={touchPad(S)}><X size={S} /></Pressable>", false],
    ["<Pressable onPress={f} style={{ ...touchBox(36), a: 1 }}><X size={24} /></Pressable>", false],
    ["<Pressable onPress={f} style={touchBox(20)}><X size={24} /></Pressable>", true],
    ["<Pressable onPress={f} style={touchPad(c ? 16 : 24)}><X size={16} /></Pressable>", true],
    ["<Pressable onPress={f} style={touchBox(c ? 20 : 36)}><X size={24} /></Pressable>", true],
    ["<Pressable onPress={f} style={touchBox(c ? 36 : 40)}><X size={24} /></Pressable>", false],
    ["<Pressable onPress={f} style={touchPad(13)}><T fontSize={13} /></Pressable>", true],
    [
      "<Pressable onPress={f} style={touchBox(36)}><X size={16} /><T fontSize={13} /></Pressable>",
      true,
    ],
    [
      "<Pressable onPress={f} style={touchPad(16)}><X size={16} /><Dot size={6} /></Pressable>",
      false,
    ],
    [
      "<Pressable onPress={f} style={{ ...touchFloor(), a: 1 }}><T fontSize={13} /></Pressable>",
      false,
    ],
    [
      'const s = StyleSheet.create({ fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } }); <View onPress={f} style={s.fill} />',
      false,
    ],
    [
      "const s = StyleSheet.create({ row: { height: 30 } }); <View onPress={f} style={s.row} />",
      true,
    ],
    ["<View onPress={f} style={StyleSheet.absoluteFill} />", false],
    ["<View onPress={f} style={[StyleSheet.absoluteFillObject, { opacity: 0.4 }]} />", false],
    [
      '<View onPress={f} style={{ ...StyleSheet.absoluteFill, backgroundColor: "black" }} />',
      false,
    ],
    ["<Pressable onPress={f} style={[styles.row, touchFloor()]} />", false],
    ['<XStack onPress={f} minHeight="$target" />', false],
    ["<XStack onPress={f} paddingVertical={8} />", true],
    ["<Text onPress={f}>link</Text>", true],
    ["<SettingsRow onPress={f} />", false],
    ["<Pressable onPress={f} style={touchPad(size)}><X size={16} /></Pressable>", true],
    ['<Pressable onPress={f} style={touchPad(16)}><X size="sm" /></Pressable>', true],
    ["<Pressable onPress={f} style={touchPad(16)}><X size={c ? 16 : s} /></Pressable>", true],
    ["<Pressable onPress={f} style={touchPad(16)}><X /></Pressable>", true],
    [
      'import * as RN from "react-native"; <RN.Pressable onPress={f}><X size={16} /></RN.Pressable>',
      true,
    ],
    ["<Pressable onPress={f} hitSlop={touchPad(16)}><X size={16} /></Pressable>", true],
    ["<Pressable onPress={f} style={[c && touchPad(16)]}><X size={16} /></Pressable>", true],
    [
      "<Pressable onPress={f} style={c ? touchPad(16) : undefined}><X size={16} /></Pressable>",
      true,
    ],
    [
      "<Pressable onPress={f} style={c ? touchPad(16) : touchBox(16)}><X size={16} /></Pressable>",
      false,
    ],
    [
      "<Pressable onPress={f} style={{ ...touchPad(16), padding: 0 }}><X size={16} /></Pressable>",
      true,
    ],
    [
      "<Pressable onPress={f} style={[touchPad(16), { paddingTop: 0 }]}><X size={16} /></Pressable>",
      true,
    ],
    ["<Pressable onPress={f} style={[touchPad(16), more]}><X size={16} /></Pressable>", true],
    [
      "<Pressable onPress={f} style={{ padding: 0, ...touchPad(16) }}><X size={16} /></Pressable>",
      false,
    ],
    ["<View onPress={f} {...touchFloor()} />", false],
    ['<View onPress={f} style={{ ...touchFloor(), marginStart: "auto" }} />', false],
    ["<View onPress={f} style={{ ...touchFloor(), minHeight: 30 }} />", true],
    ["<Pressable onPress={f} style={{ height: 44, width: 10 }} />", true],
    ["<Pressable onPress={f} style={{ height: 44, width: c ? 44 : w }} />", true],
    ["<Pressable onPress={f} style={{ height: 44, width: 44 }} />", false],
  ])("%s shows no floor: %s", (source, expected) => {
    expect(unprovenTargets("probe.tsx", parseTsx(source)).length > 0).toBe(expected);
  });

  it.each([
    ['import { Pressable } from "react-native";', 1],
    ['import type { Pressable } from "react-native";', 0],
    ['import { type Pressable, View } from "react-native";', 0],
    ['import * as RN from "react-native"; <RN.Pressable />;', 1],
    ['import * as RN from "react-native"; <RN.View />;', 0],
  ])("%s imports %i press components", (source, count) => {
    expect(rnPressables("probe.tsx", parseTsx(source))).toHaveLength(count);
  });

  it("finds no press box that does not show it reaches the floor", () => {
    const found = tree
      .filter(({ name }) => !(name in READER_OWNED))
      .flatMap(({ name, file }) => unprovenTargets(name, file))
      .map(label);

    expect(found).toEqual([]);
  });

  it("finds no control whose own box is under the floor", () => {
    const found = tree
      .filter(({ name }) => !(name in READER_OWNED))
      .flatMap(({ name, file }) => smallTargets(name, file))
      .map(label);

    expect(found).toEqual([]);
  });

  it("finds no react-native press component outside ui", () => {
    const allowed = new Set([...Object.keys(READER_OWNED), ...RN_PRESS_KEPT]);
    const found = outsideUi
      .filter(({ name }) => !allowed.has(name))
      .flatMap(({ name, file }) => rnPressables(name, file))
      .map(label);

    expect(found).toEqual([]);
  });

  // Each exemption must still be needed by the check it lifts.
  it("keeps no exemption a file has outgrown", () => {
    const fires = (name: string, checks: ((name: string, file: ts.SourceFile) => Finding[])[]) => {
      const file = tree.find((entry) => entry.name === name)?.file ?? parseTsx("");
      return checks.some((check) => check(name, file).length > 0);
    };
    const outgrown = [
      ...Object.entries(READER_OWNED)
        .filter(([name]) => !fires(name, [smallTargets, unprovenTargets]))
        .map(([name, reason]) => `${name}: ${reason}`),
      ...RN_PRESS_KEPT.filter((name) => !fires(name, [rnPressables])),
    ];

    expect(outgrown).toEqual([]);
  });
});

// Pure sizing tables and math for Text and the text fields. Kept free of
// Tamagui imports so jest can test the scaling without rendering.

/** A font size and its line box, in points. */
type SizeValues = { fontSize: number; lineHeight: number };

/**
 * Line box as a ratio of the font size. Arabic is cursive and carries diacritics,
 * so 1.3 is the floor for display text and body wants 1.5 or looser. The size
 * table takes its line boxes from these ratios.
 */
export const ROLE_RATIO = {
  display: 1.3,
  /** Above `TITLE_COMPACT_MAX`; at or below it a title takes `titleLoose`. */
  title: 1.3,
  /** A title or subtitle at any size, with the looser line box. */
  titleLoose: 1.4,
  helper: 1.5,
  body: 1.6,
  /** Fully vowelled Arabic, where shadda and a haraka stack above the ascent:
   * 1.8 or looser once rounded, at 10pt and up. */
  vowelled: 1.85,
} as const;

export type TextRole = keyof typeof ROLE_RATIO;

/** The largest font size that still sets a title on the looser line box. */
const TITLE_COMPACT_MAX = 24;

/** The smallest font size any text renders at, at the smallest text size. */
export const TYPE_FLOOR = 11;

/** Helper text's size; at or below it the table takes the helper ratio. */
const HELPER_SIZE = 13;

/** The smallest headline size; from it up to `TITLE_COMPACT_MAX` the table
 * takes the title ratio. */
const HEADLINE_SIZE = 22;

/** Font size of each step, in points, keyed as createFont keys its scale. The
 * smallest step is the floor. */
export const FONT_SIZE_STEPS = {
  1: TYPE_FLOOR,
  2: 12,
  "2.75": 13,
  3: 14,
  "3.75": 15,
  4: 16,
  5: 18,
  6: 20,
  "6.5": 22,
  7: 24,
  "7.5": 26,
  8: 30,
  "8.5": 32,
  9: 36,
  10: 48,
  "10.5": 40,
  "10.75": 52,
  11: 54,
  12: 80,
} as const satisfies Record<string, number>;

type FontStep = keyof typeof FONT_SIZE_STEPS;

/** A step as Text and Tamagui props spell it: `$1`, `$2.75`. */
export type FontSizeToken = `$${FontStep}`;

/** The line box the size table gives a font size, from the role it plays at
 * that size: helper at 13 and below, body up to the headline size, a loose
 * title up to 24, display above. */
const tableRole = (fontSize: number): TextRole => {
  if (fontSize > TITLE_COMPACT_MAX) return "display";
  if (fontSize >= HEADLINE_SIZE) return "titleLoose";
  if (fontSize <= HELPER_SIZE) return "helper";
  return "body";
};

export const tableLineHeight = (fontSize: number): number =>
  Math.round(fontSize * ROLE_RATIO[tableRole(fontSize)]);

/** Each step's size and line box, built once for both tables below. */
const STEP_ROWS = Object.entries(FONT_SIZE_STEPS).map(([step, fontSize]) => {
  const row: SizeValues = { fontSize, lineHeight: tableLineHeight(fontSize) };
  return [step, row] as const;
});

/** Size and line box of each token. Android's Fabric renderer rejects string
 * token values for fontSize on RCTText, so Text resolves them here. */
export const FONT_SIZES = Object.fromEntries(STEP_ROWS.map(([step, row]) => [`$${step}`, row]));

/** The size and line-height columns createFont takes, so the Tamagui fonts
 * and Text read the same numbers. createFont types line heights as partial. */
export const FONT_SCALE: {
  size: typeof FONT_SIZE_STEPS;
  lineHeight: Partial<Record<FontStep, number>>;
} = {
  size: FONT_SIZE_STEPS,
  lineHeight: Object.fromEntries(STEP_ROWS.map(([step, row]) => [step, row.lineHeight])),
};

export const SIZE_MAP = {
  "2xs": "$1",
  xs: "$2",
  sm: "$2",
  md: "$3",
  lg: "$4",
  xl: "$5",
  "2xl": "$6",
  "3xl": "$7",
  "4xl": "$8",
  "5xl": "$9",
  helper: "$2.75",
  label: "$3.75",
  heading: "$7.5",
  headline: "$6.5",
  figure: "$8.5",
  display: "$10.5",
  // Today's count in a large bowl.
  figureMd: "$10.5",
  figureLg: "$11",
  displayMd: "$10.75",
  displayLg: "$12",
} as const satisfies Record<string, FontSizeToken>;

export type TextSize = keyof typeof SIZE_MAP;

/** Undefined when no role is set, so the size table keeps its own line box. */
export const roleLineHeight = (
  role: TextRole | undefined,
  fontSize: number
): number | undefined => {
  if (role == null) return undefined;
  const key = role === "title" && fontSize <= TITLE_COMPACT_MAX ? "titleLoose" : role;
  return Math.round(fontSize * ROLE_RATIO[key]);
};

export const resolveFontSize = (value: unknown): number | undefined => {
  if (value == null) return undefined;
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.startsWith("$")) {
    return FONT_SIZES[value]?.fontSize;
  }
  const num = Number(value);
  return isNaN(num) ? undefined : num;
};

/** A token reads the line-height column, where resolveFontSize reads the font one. */
export const resolveLineHeight = (value: unknown): number | undefined => {
  if (value == null) return undefined;
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.startsWith("$")) {
    return FONT_SIZES[value]?.lineHeight;
  }
  const num = Number(value);
  return isNaN(num) ? undefined : num;
};

/** Font and line box at app text scale `m`, for Text and the text fields. An
 * explicit box scales with the font; a bare fontSize leaves the box unset. */
export const resolveTextSizing = (
  m: number,
  fontSize: unknown,
  sizeValues: SizeValues,
  lineHeight?: unknown
): { fontSize: number | undefined; lineHeight: number | undefined } => {
  const base = fontSize != null ? resolveFontSize(fontSize) : sizeValues.fontSize;
  const explicitBox = lineHeight != null ? resolveLineHeight(lineHeight) : undefined;
  const box = explicitBox ?? (fontSize != null ? undefined : sizeValues.lineHeight);

  return {
    fontSize: base == null ? undefined : base * m,
    lineHeight: box == null ? undefined : box * m,
  };
};

/** A size's row in the table; an unknown size takes md's. */
export const sizeValuesOf = (size: TextSize): SizeValues =>
  FONT_SIZES[SIZE_MAP[size]] ?? FONT_SIZES[SIZE_MAP.md];

/** A token size's font and line box at scale `m`, as Text renders it. */
export const tokenLine = (m: number, size: TextSize, typography?: TextRole): SizeValues => {
  const { fontSize, lineHeight } = sizeValuesOf(size);
  return {
    fontSize: fontSize * m,
    lineHeight: (roleLineHeight(typography, fontSize) ?? lineHeight) * m,
  };
};

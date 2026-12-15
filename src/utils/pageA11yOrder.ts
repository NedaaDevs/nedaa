/** The parts of an engine page a screen reader moves through. */
export const PAGE_A11Y_PART = {
  PAGE: "page",
  HEAD: "head",
  AYAHS: "ayahs",
  TURNER: "turner",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type PAGE_A11Y_PART = (typeof PAGE_A11Y_PART)[keyof typeof PAGE_A11Y_PART];

/** The nativeID of one part of a page. */
export const pageA11yId = (page: number, part: PAGE_A11Y_PART) => `engine-${page}-${part}`;

// These orders take effect only with RN's enableAccessibilityOrder flag on.

/** A page's order: its head if drawn inside it, its ayahs, then its turner. */
export const pageA11yOrder = (page: number, head: boolean): string[] => [
  ...(head ? [pageA11yId(page, PAGE_A11Y_PART.HEAD)] : []),
  pageA11yId(page, PAGE_A11Y_PART.AYAHS),
  pageA11yId(page, PAGE_A11Y_PART.TURNER),
];

/** A page or spread's order: the earlier page first, whatever the UI's
 *  direction; a head drawn outside its page comes just before it. */
export const unitA11yOrder = (pages: number[], headsOutside: boolean): string[] =>
  [...pages]
    .sort((a, b) => a - b)
    .flatMap((page) => [
      ...(headsOutside ? [pageA11yId(page, PAGE_A11Y_PART.HEAD)] : []),
      pageA11yId(page, PAGE_A11Y_PART.PAGE),
    ]);

import { OpeningTab, type OpeningTabValue } from "@/enums/app";
import { DURATION_MS } from "@/constants/Motion";

/** Each bar tab's entry by route name, in the bar's order. */
const TAB_ITEM = {
  [OpeningTab.HOME]: { name: OpeningTab.HOME, title: "a11y.tab.home" },
  [OpeningTab.QURAN]: { name: OpeningTab.QURAN, title: "a11y.tab.quran" },
  [OpeningTab.ATHKAR]: { name: OpeningTab.ATHKAR, title: "a11y.tab.athkar" },
  [OpeningTab.TOOLS]: { name: OpeningTab.TOOLS, title: "a11y.tab.tools" },
} as const satisfies {
  [Name in OpeningTabValue]: { name: Name; title: string };
};

export type TabItem = (typeof TAB_ITEM)[OpeningTabValue];

/** The bar's tabs in the order it shows them. */
export const TAB_ITEMS: readonly TabItem[] = Object.values(TAB_ITEM);

/** A tab's entry by its route name. */
export const tabItem = (name: OpeningTabValue): TabItem => TAB_ITEM[name];

/** The floating bar's gap above the bottom edge; no space token is 18. */
export const TAB_BAR_EDGE_GAP = 18;

/** The gap on each side of the bar, shared with the mini player above it. */
export const TAB_BAR_SIDE_GAP = "$3.5";

/** When the bar closes to one round button while a list scrolls, in pt and ms. */
export const TAB_BAR_COLLAPSE = {
  /** At or below this offset from the top, the bar stays open. */
  TOP_OFFSET: 120,
  /** Downward travel since the last turn that closes the bar. */
  COLLAPSE_TRAVEL: 48,
  /** Upward travel that opens it; shorter, so a jitter cannot flicker it. */
  EXPAND_TRAVEL: 24,
  /** How long a list rests before the bar opens. */
  REST_MS: 400,
  /** Content no taller than its view plus this never closes the bar. */
  SHORT_CONTENT_SLACK: 120,
  CLOSE_MS: 260,
  OPEN_MS: DURATION_MS.SETTLE,
  /** The system font scale from which the bar stays open. */
  FONT_SCALE_LIMIT: 1.3,
  /** A glide starting this soon after a finger lifts is that finger's fling. */
  FLING_GRACE_MS: 250,
} as const;

/** How the pill becomes the round button. */
export const TAB_BAR_MORPH = {
  /** The pill's own surface narrows into the button. */
  RESIZE: "resize",
  /** The pill and a separate button cross-fade where they stand. */
  FADE: "fade",
} as const;

export type TabBarMorph = (typeof TAB_BAR_MORPH)[keyof typeof TAB_BAR_MORPH];

/** The morph with motion on; FADE if resizing glass costs frames on a device. */
export const TAB_BAR_MORPH_MODE: TabBarMorph = TAB_BAR_MORPH.RESIZE;

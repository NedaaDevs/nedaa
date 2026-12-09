import { OpeningTab, type OpeningTabValue } from "@/enums/app";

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

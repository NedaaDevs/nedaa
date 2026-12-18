import type { BottomTabNavigationOptions } from "expo-router/js-tabs";
import type { VerticalBarEdgeIOS } from "expo-status-bar";

/** Where the tabs show: bar, rail, Apple's side column, or nowhere. */
export const TAB_PLACE = { BAR: "bar", RAIL: "rail", COLUMN: "column", NONE: "none" } as const;

/** The side of the frame the tabs stand on, in reading order. */
export const TAB_EDGE = { START: "start", END: "end" } as const;
export type TabEdge = (typeof TAB_EDGE)[keyof typeof TAB_EDGE];

export type TabPlacement =
  | { place: typeof TAB_PLACE.BAR }
  | { place: typeof TAB_PLACE.NONE }
  | { place: typeof TAB_PLACE.RAIL; edge: typeof TAB_EDGE.START }
  | { place: typeof TAB_PLACE.COLUMN; edge: TabEdge };

/** Where the tabs start in Apple's side column: its camera, clock and battery end near 152. */
export const COLUMN_TABS_TOP = 160;

/** Apple's names for its vertical bar's side. */
export const APPLE_EDGE = {
  LEADING: "leading",
  TRAILING: "trailing",
} as const satisfies Record<string, VerticalBarEdgeIOS>;

// The tab view's frame before or after the scenes, in tree order.
export const TAB_BAR_POSITION = {
  FIRST: "left",
  LAST: "bottom",
} as const satisfies Record<string, BottomTabNavigationOptions["tabBarPosition"]>;

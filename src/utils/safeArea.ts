import type { EdgeInsets } from "react-native-safe-area-context";

import {
  BACK_DESTINATION,
  TAB_GROUP,
  type BackDestinationEntry,
} from "@/constants/BackDestinations";
import { TAB_BAR_EDGE_GAP } from "@/constants/TabBar";
import { TOAST_GAP } from "@/constants/Toast";

// Side insets as start and end padding, in the view's direction:
// Fabric turns left and right into start and end on an RTL phone.
export const sidePadding = ({ left, right }: Pick<EdgeInsets, "left" | "right">, isRTL: boolean) =>
  isRTL ? { paddingStart: right, paddingEnd: left } : { paddingStart: left, paddingEnd: right };

const [, QURAN_TAB] = BACK_DESTINATION.QURAN.route.split("/");

/** The Quran tab or a screen under it. */
export const isQuranSegments = (segments: readonly string[]) =>
  segments[0] === TAB_GROUP && segments[1] === QURAN_TAB;

const DESTINATIONS: readonly BackDestinationEntry[] = Object.values(BACK_DESTINATION);

const SKY_ROUTES: ReadonlySet<string> = new Set(
  DESTINATIONS.filter(({ sky }) => sky).map(({ route }) => route)
);

/** A screen drawn on the sky, by the navigator's name for it. */
export const isSkyRoute = (route: string) => SKY_ROUTES.has(route);

type ToastPlacement = {
  segments: readonly string[];
  tabBarHeight: number;
  insetBottom: number;
  // How far a screen's own foot controls rise from the screen's bottom.
  floor?: number;
};

// On a tab route the measured frame covers the bar and any mini player, the
// inset its floor; elsewhere that measurement is stale.
export const toastBottom = ({ segments, tabBarHeight, insetBottom, floor = 0 }: ToastPlacement) =>
  Math.max(segments[0] === TAB_GROUP ? Math.max(tabBarHeight, insetBottom) : insetBottom, floor) +
  TOAST_GAP;

type TabBarEdge = { android: boolean; insetBottom: number };

// iOS's bottom inset is the home indicator, which the gap holds; Android's is
// a navigation bar, which the bar must clear.
export const tabBarEdgeGap = ({ android, insetBottom }: TabBarEdge) =>
  android ? Math.max(TAB_BAR_EDGE_GAP, insetBottom) : TAB_BAR_EDGE_GAP;

import { createContext } from "react";
import { Easing, type SharedValue } from "react-native-reanimated";

import { SHEET_CURVE } from "@/constants/Motion";
import { TAB_BAR_COLLAPSE } from "@/constants/TabBar";

const { CLOSE_MS } = TAB_BAR_COLLAPSE;

/** Each part's stretch of the fold, as fractions of the 260 ms close. */
export const FOLD_STRETCH = {
  /** 0 to 90 ms: the labels fade first, so no text is squeezed. */
  LABELS: [0, 90 / CLOSE_MS],
  /** 60 to 150 ms: the other tabs fade before the pill narrows past them. */
  OTHERS: [60 / CLOSE_MS, 150 / CLOSE_MS],
  /** 90 to 260 ms: the pill narrows and the chosen tab travels to the start. */
  SHAPE: [90 / CLOSE_MS, 1],
} as const;

/** From here on the bar counts as closed: its tabs stop taking touches. */
export const FOLDED_FROM = 0.5;

const sheet = Easing.bezierFn(...SHEET_CURVE);

/** How far through its stretch a part is, 0 to 1. */
export const foldStretch = (progress: number, [from, to]: readonly [number, number]) => {
  "worklet";
  return Math.min(1, Math.max(0, (progress - from) / (to - from)));
};

/** The shape's stretch on the sheet curve. */
export const foldShape = (progress: number) => {
  "worklet";
  return sheet(foldStretch(progress, FOLD_STRETCH.SHAPE));
};

type Geometry = { trackWidth: number; inset: number; count: number; index: number; side: number };

/** Where the chosen tab sits open, and how far it moves to the button. */
export const foldGeometry = ({ trackWidth, inset, count, index, side }: Geometry) => {
  const tab = (trackWidth - 2 * inset) / count;
  const offset = index * tab;
  const mark = side - 2 * inset;
  // From the tab's centre to the button's, along the start edge.
  return { tab, offset, mark, travel: mark / 2 - offset - tab / 2 };
};

/** What a tab reads to fold: the progress, and whether it fades instead. */
export type TabBarFoldState = { progress: SharedValue<number>; fade: boolean };

export const TabBarFoldContext = createContext<TabBarFoldState | null>(null);

import { use, useEffect, useEffectEvent } from "react";
import type { ViewStyle } from "react-native";

import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { useHingeShift } from "@/hooks/useHingeShift";

type ReaderEdgeOptions = {
  /** The bars show now. */
  shown: boolean;
  /** The bars sit above and below the page, not over it. */
  beside?: boolean;
  /** The page is one long scroll. */
  scrolls: boolean;
  /** Two facing pages show. */
  spread: boolean;
  /** Told as the bars show and leave; `null` once they are gone for good. */
  onShownChange?: (shown: boolean | null) => void;
};

export type ReaderEdge = {
  /** What the top bar pads to clear the status bar. */
  barTop: number;
  /** Where the page sits; the same whether the bars show or not. */
  pageStyle: ViewStyle;
};

/**
 * How a view's bars and page meet the status bar, one rule for every view. The
 * screen owns the status bar and shows it with the bars.
 */
export const useReaderEdge = ({
  shown,
  beside = false,
  scrolls,
  spread,
  onShownChange,
}: ReaderEdgeOptions): ReaderEdge => {
  // The screen pads its top unless it draws under the status bar.
  const barTop = use(UnderStatusBarContext) ?? 0;
  const report = useEffectEvent((value: boolean | null) => onShownChange?.(value));
  useEffect(() => {
    report(shown);
  }, [shown]);
  useEffect(() => () => report(null), []);

  // Apple's side column takes width only while the status bar shows; the
  // bars must not move two pages off the hinge.
  const translateX = useHingeShift(spread);
  // A whole page runs from the window's top, under floating bars; a scroll
  // starts below the status bar, and bars beside the page clear it themselves.
  const paddingTop = scrolls && !beside ? barTop : 0;
  return { barTop, pageStyle: { paddingTop, transform: [{ translateX }] } };
};

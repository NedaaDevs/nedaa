import { screen } from "@testing-library/react-native";

import { PANE_PART } from "@/components/ui/pane-pair";
import { AppDirection } from "@/enums/app";
import { YOGA_ERRATA, layOutHost, type Span } from "@/test-helpers/yogaPlacement";

/** Where the end pane sits against the start pane. */
export const PANE_PLACEMENT = { BESIDE: "beside", STACKED: "stacked" } as const;
export type PanePlacement = (typeof PANE_PLACEMENT)[keyof typeof PANE_PLACEMENT];

/** Whether `first` ends before `next` begins. */
const endsBefore = (first: Span, next: Span) => first.left + first.width <= next.left;

/**
 * How Yoga places the rendered pair in a window `width` wide: side by side, in reading order
 * for `direction`, or one over the other.
 */
export const panePlacement = async (
  width: number,
  direction: AppDirection
): Promise<PanePlacement> => {
  const layout = await layOutHost(screen.getByTestId(PANE_PART.PAIR), {
    width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  const start = layout.span(screen.getByTestId(PANE_PART.START));
  const end = layout.span(screen.getByTestId(PANE_PART.END));
  const ltr = direction === AppDirection.LTR;
  const beside = ltr ? endsBefore(start, end) : endsBefore(end, start);
  return beside ? PANE_PLACEMENT.BESIDE : PANE_PLACEMENT.STACKED;
};

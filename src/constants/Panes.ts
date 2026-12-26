/** How many panes a width holds. */
export const PANES = { ONE: "one", TWO: "two" } as const;

export type Panes = (typeof PANES)[keyof typeof PANES];

/** Pane widths in points, at the default text size. */
export const PANE_WIDTH = {
  /** The narrowest a page still reads at: 300 of text inside its 20 pt gutters. */
  MIN: 340,
  /** The narrowest beside a fold: a small phone's window. */
  FOLD_MIN: 320,
  /** The widest a start pane grows before the end pane takes the rest. */
  START_MAX: 480,
  /** The space between the panes where no fold sets it. */
  GAP: 16,
} as const;

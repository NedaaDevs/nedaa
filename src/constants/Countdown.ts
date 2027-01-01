import type { TextSize } from "@/components/ui/text/sizing";

/** Which way the focus figure counts: to the next prayer, or from the last. */
export const COUNT_AXIS = { UNTIL: "until", SINCE: "since" } as const;

export type CountAxis = (typeof COUNT_AXIS)[keyof typeof COUNT_AXIS];

/** The widest figures a count shows, with and without an hour of seconds. */
export const COUNT_WIDEST = { minutes: "00:00", hours: "00:00:00" } as const;

/** Arabic-script digits differ in width: a slot's share of the widest of them. */
export const NARROW_SLOT_RATIO = 0.93;

/** A figure's one-off whirl to its value on open or switch. */
export const SPIN = { ms: 700 } as const;

/** How long a prayer stays in focus after its time comes in. */
export const PRAYER_FOCUS = { activeMs: 30 * 60_000 } as const;

/** The focus block's layout: a row, or centred in the bowl. */
export const FOCUS_LAYOUT = { ROW: "row", CENTRED: "centred" } as const;

export type FocusLayout = (typeof FOCUS_LAYOUT)[keyof typeof FOCUS_LAYOUT];

/** How large the focus block is set: a phone's, or one of a large bowl's two. */
export const FOCUS_SIZE = { BASE: "base", MEDIUM: "medium", LARGE: "large" } as const;

export type FocusSize = (typeof FOCUS_SIZE)[keyof typeof FOCUS_SIZE];

type FocusLook = {
  label: TextSize;
  name: TextSize;
  figure: TextSize;
  caption: TextSize;
  /** Between the name and the figure, when centred. */
  gap: number;
  /** The block's top inside the bowl. */
  top: number;
};

/** Each size's text sizes and spacing. */
export const FOCUS_LOOK = {
  [FOCUS_SIZE.BASE]: {
    label: "md",
    name: "display",
    figure: "figure",
    caption: "helper",
    gap: 0,
    // Clear of a body at the crest.
    top: 30,
  },
  [FOCUS_SIZE.MEDIUM]: {
    label: "label",
    name: "displayMd",
    figure: "figureMd",
    caption: "md",
    gap: 6,
    top: 52,
  },
  [FOCUS_SIZE.LARGE]: {
    label: "2xl",
    name: "displayLg",
    figure: "figureLg",
    caption: "lg",
    gap: 12,
    top: 78,
  },
} as const satisfies Record<FocusSize, FocusLook>;

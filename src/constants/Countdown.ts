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

/** The Umrah home on a window with room for a large drawing over the rites. */
export const UMRAH_LARGE = {
  /** The tawaf ring's size, in points; the least is at the base text size. */
  ring: { least: 188, most: 480 },
  /** The height the page needs besides the ring, at the base text size. */
  rest: {
    beside: 400,
    stacked: 600,
    /** What an upright page adds before an Umrah starts. */
    intro: 72,
  },
  /** Between the drawing and the words beside it. */
  gap: 32,
  /** A wide drawing's width against the ring's. */
  wide: 1.5,
  /** The widest button. */
  action: 460,
} as const;

/** An upright window shorter than this many widths lacks a phone's height for the rites. */
export const UMRAH_SQUAT_BELOW = 1.6;

/** Test ids for the large layout's parts. */
export const UMRAH_LARGE_PART = {
  ROOT: "umrah-large",
  DRAWING: "umrah-large-drawing",
  /** What the drawing covers of the sky. */
  COVER: "umrah-large-cover",
  WORDS: "umrah-large-words",
} as const;

import { BRIGHTNESS } from "@/constants/Palette";

/** The native splash's background and logo size, as `app.json` sets them. */
export const SPLASH_GROUND = {
  [BRIGHTNESS.LIGHT]: "#D8EBF6",
  [BRIGHTNESS.DARK]: "#000103",
} as const;
export const SPLASH_LOGO_SIZE = 200;

/** The logo's colour in each splash image, and the mark's scale inside it. */
export const SPLASH_MARK = {
  [BRIGHTNESS.LIGHT]: "#005372",
  [BRIGHTNESS.DARK]: "#DCEAF2",
} as const;
export const SPLASH_MARK_SCALE = 0.88158;

/**
 * The handover's motion, all from one start. The edges are shares of the frame
 * each one crosses: the window for the ground, the logo for its mask. One frame
 * moves the motion on by at most MAX_STEP_MS, so a long frame cannot skip it.
 */
export const SPLASH_REVEAL = {
  RISE_MS: 600,
  DISSOLVE_MS: 520,
  MAX_STEP_MS: 17,
  GROUND_EDGE: 0.46,
  MARK_EDGE: 0.91,
} as const;

/** How the native splash leaves. Android ignores `fade` and always fades. */
export const SPLASH_EXIT = {
  /** Every start without the motion. */
  FADE: { duration: 300, fade: true },
  /** Under the cover, which shows the same frame. */
  CUT: { duration: 0, fade: false },
} as const;

export const SPLASH_PART = {
  COVER: "splash-cover",
  GROUND: "splash-ground",
  GROUND_EDGE: "splash-ground-edge",
  LOGO: "splash-logo",
  MARK: "splash-mark",
  MARK_EDGE: "splash-mark-edge",
} as const;

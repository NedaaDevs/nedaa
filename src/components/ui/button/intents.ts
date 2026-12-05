import type { ColorToken } from "@/constants/Palette";

/** The four buttons the design allows. */
export const BUTTON_INTENT = {
  PRIMARY: "primary",
  OUTLINE: "outline",
  LINK: "link",
  DESTRUCTIVE: "destructive",
} as const;

export type ButtonIntent = (typeof BUTTON_INTENT)[keyof typeof BUTTON_INTENT];

/** A link's voice: a way out is quiet; a way on takes the accent. */
export const LINK_TONE = {
  QUIET: "quiet",
  ACCENT: "accent",
} as const;

export type LinkTone = (typeof LINK_TONE)[keyof typeof LINK_TONE];

/** The link's ink for each tone. */
export const LINK_TONE_INK = {
  [LINK_TONE.QUIET]: "fg",
  [LINK_TONE.ACCENT]: "accentText",
} as const satisfies Record<LinkTone, ColorToken>;

/** A disabled button's opacity, across fill, label and icon. */
export const DISABLED_OPACITY = 0.4;

type IntentColors = {
  /** `null` draws no fill, so the label reads against the ground. */
  fill: ColorToken | null;
  /** The label, icon and spinner. */
  ink: ColorToken;
  /** The outline's inset ring; `null` draws none. */
  ring: ColorToken | null;
};

/** Each intent's colours as theme keys; the accent fill inks in the sky. */
export const BUTTON_INTENT_COLORS = {
  [BUTTON_INTENT.PRIMARY]: { fill: "accent", ink: "bg", ring: null },
  [BUTTON_INTENT.OUTLINE]: { fill: "surfaceGlass", ink: "fg", ring: "hairline" },
  [BUTTON_INTENT.LINK]: { fill: null, ink: LINK_TONE_INK[LINK_TONE.QUIET], ring: null },
  [BUTTON_INTENT.DESTRUCTIVE]: { fill: "surfaceGlass", ink: "danger", ring: "danger" },
} as const satisfies Record<ButtonIntent, IntentColors>;

/** The label, icon and spinner ink; only a link reads its tone. */
export const inkOf = (intent: ButtonIntent, tone: LinkTone): ColorToken =>
  intent === BUTTON_INTENT.LINK ? LINK_TONE_INK[tone] : BUTTON_INTENT_COLORS[intent].ink;

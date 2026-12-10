/** Where the look chooser opens from. */
export const CHOOSER_MODE = {
  /** A first visit to Athkar: the chooser floats above the tab bar until a look is kept. */
  FIRST: "first",
  /** Athkar settings: a screen of its own, with a way back. */
  SETTINGS: "settings",
} as const;

export type ChooserMode = (typeof CHOOSER_MODE)[keyof typeof CHOOSER_MODE];

/** Where the look chooser opens from. */
export const CHOOSER_MODE = {
  /** A first visit to Athkar: the chooser floats above the tab bar until a look is kept. */
  FIRST: "first",
  /** Athkar settings: a screen of its own, with a way back. */
  SETTINGS: "settings",
} as const;

export type ChooserMode = (typeof CHOOSER_MODE)[keyof typeof CHOOSER_MODE];

/**
 * Window height, in points, under which the open chooser gives the reader
 * more room: iPhone SE and a foldable's outer screen. Window height, since
 * the device class reads the shorter edge and cannot see it.
 */
export const CHOOSER_SHORT_SCREEN = 700;

/** Whether the open chooser keeps only the looks and its buttons. */
export const isChooserShortScreen = (windowHeight: number) => windowHeight < CHOOSER_SHORT_SCREEN;

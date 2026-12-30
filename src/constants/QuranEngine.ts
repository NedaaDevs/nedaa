import type { HighlightMode } from "@quran.ws/qvp-react-native";

import { HighlightColor } from "@/enums/quran";
import { EnginePaper } from "@/enums/quranReader";

// The ayah sheet's colour row before any is used, as its approved design sets.
export const HIGHLIGHT_FIRST_COLOURS: readonly HighlightColor[] = [
  HighlightColor.AMBER,
  HighlightColor.GREEN,
  HighlightColor.BLUE,
  HighlightColor.RED,
];

// A padded page is this many units wide: page marks are sized in its units.
export const ENGINE_PAGE_UNITS = 357;

// The manifest's keys for the only file formats the bundled engine reads.
export const ENGINE_FORMAT = {
  PAGES: "qvp1",
  ORNAMENTS: "qvo2",
} as const;

// Ids of the bands an engine page draws.
export const ENGINE_BAND = {
  HIGHLIGHT: "highlight",
  SELECTION: "selection",
  RECITATION: "recitation",
  LANDING: "landing",
} as const;

// How long the recitation band glides from one ayah to the next.
export const RECITATION_GLIDE_MS = 120;

// How long the ayah a jump lands on stays marked, and how long its mark fades.
export const LANDING_MARK_MS = 4000;
export const LANDING_FADE_MS = 300;

// How long Continuous waits for a landing's page that never reports ready or
// failed; past it the list moves to the page's top.
export const LANDING_READY_CAP_MS = 1500;
// How long a new text size waits for the word under the fingers.
export const WORD_UNDER_FINGERS_CAP_MS = 150;
// How long a landing waits for the list to reach the rest before it names pages again.
export const REST_REACH_MS = 1000;

// How long a way back, to a page or to the saved place, stays offered.
export const BACK_PILL_MS = 6000;

// How long the reader stays on a page before it becomes the saved place.
export const PLACE_DWELL_MS = 3000;

// How far above its landing point a finger rises to scrub finely, in pt.
export const FINE_LIFT_PT = 48;
// A fine drag moves the slider's thumb at this share of the finger's speed.
export const FINE_SPEED = 0.25;

// The engine's highlight style modes: a band behind the ink, the ink's own
// colour, or both.
export const ENGINE_HIGHLIGHT_MODE = {
  BAND: "band",
  INK: "ink",
  BOTH: "both",
} as const satisfies Record<string, HighlightMode>;

// A coloured recited word's ink per paper: the band's hue at 4.5:1 or more on
// the paper with the reader theme's wash over it, and apart from the body ink.
export const RECITED_WORD_INK: Record<EnginePaper, string> = {
  [EnginePaper.NEDAA]: "#1C6488",
  [EnginePaper.WHITE]: "#7A5A12",
  [EnginePaper.SEPIA]: "#7A5A12",
  [EnginePaper.NIGHT]: "#5EA2CB",
};

// The engine's word forms; the sheet shows the Uthmani rasm, and a screen
// reader speaks the plain spelling its Arabic voice reads correctly.
export const ENGINE_WORD_FORM = {
  RASM_UTHMANI: "rasmUthmani",
  RASM_IMLAI: "rasmImlai",
} as const;

// The engine view's own long-press on iOS; it wins any press held longer.
export const ENGINE_LONG_PRESS_MS = 350;
// The ayah sheet's long-press, set to end before the engine's claims the touch.
export const AYAH_PRESS_MS = 300;
// Prefix of the screen reader's action that opens one ayah's sheet.
export const AYAH_ACTION = "ayah:";

export const CONTINUOUS_PAN_GESTURE = "engine-continuous-drag";

/** What put the reader's bars up, which decides how long they stay. */
export const RAISED_BY = {
  /** A finger, or the reader as it opens: they leave after the wait. */
  TOUCH: "touch",
  /** Their button, called by name: they stay until closed. */
  NAME: "name",
} as const;
export type RaisedBy = (typeof RAISED_BY)[keyof typeof RAISED_BY];

import { createContext, use } from "react";

/** A point on the screen, in window points. */
export type RevealPoint = { x: number; y: number };

export type QuranReveal = {
  /** Opens the Quran tab: its paper grows from where the tab was pressed. */
  open: (from?: RevealPoint) => void;
  /** Leaves for Home: the paper shrinks back into the tab. */
  close: () => void;
  /** The reader has drawn a page, so the paper over it may lift. */
  drawn: () => void;
};

// Holds no Reanimated import, so the tab buttons load without it.
export const QuranRevealContext = createContext<QuranReveal | null>(null);

/** Null off the tabs, where the reader opens and closes at once. */
export const useQuranReveal = (): QuranReveal | null => use(QuranRevealContext);

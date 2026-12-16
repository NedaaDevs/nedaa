import { create } from "zustand";

type RecitedWordBandState = {
  // Pages drawing a coloured recited word over its band.
  pages: number;
};

const useRecitedWordBandStore = create<RecitedWordBandState>()(() => ({ pages: 0 }));

// Counts a page drawing a coloured word over its band; the return releases it.
export const holdBandUnderInk = (): (() => void) => {
  useRecitedWordBandStore.setState((s) => ({ pages: s.pages + 1 }));
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    useRecitedWordBandStore.setState((s) => ({ pages: s.pages - 1 }));
  };
};

// Whether a page draws a coloured recited word over its band.
export const useBandUnderInk = () => useRecitedWordBandStore((s) => s.pages > 0);

import { useCallback, useEffect, useRef, useState } from "react";
import type { TextInstance, TextLayoutEvent } from "react-native";

import type { AyahTextData } from "@/types/quran";
import type { AyahRef } from "@/utils/mushafAddress";
import { recitedLineIn, type TextLine } from "@/utils/recitedLine";
import { withoutBasmala } from "@/utils/quranVerse";

export type WindowLine = { top: number; bottom: number };
// Where the same line is now; tells nothing once the word has moved on.
export type LookAgain = (seen: (line: WindowLine) => void) => void;
export type OnRecitedLine = (line: WindowLine, lookAgain: LookAgain) => void;

type Inputs = {
  ayahs: readonly AyahTextData[];
  at: { surah: number | null; ayah: number | null } | null;
  // The recited word, counted from 1.
  word: number;
  onLine?: OnRecitedLine;
};

/** Tells where the recited word's line is in the window, from the laid-out text. */
export const useRecitedLine = ({ ayahs, at, word, onLine }: Inputs) => {
  const blocks = useRef(new Map<number, TextInstance>());
  const lines = useRef(new Map<number, TextLine[]>());
  // Counts layouts of the recited surah alone, so no other one draws again.
  const [layouts, setLayouts] = useState(0);
  const recited = useRef<number | null>(null);
  const surah = at?.surah ?? null;
  const ayah = at?.ayah ?? null;

  useEffect(() => {
    recited.current = surah;
    const own = surah === null ? undefined : lines.current.get(surah);
    if (!onLine || surah === null || ayah === null || !own) return;
    const block = ayahs
      .filter((a) => a.surahNumber === surah)
      .map((a) => ({
        surah,
        ayah: a.ayahNumber,
        text: withoutBasmala({ surah, ayah: a.ayahNumber }, a.text),
      }));
    const line = recitedLineIn(own, block, { surah, ayah } satisfies AyahRef, word);
    if (!line) return;
    let live = true;
    const look: LookAgain = (seen) =>
      blocks.current.get(surah)?.measureInWindow((_x, y) => {
        if (live) seen({ top: y + line.y, bottom: y + line.y + line.height });
      });
    look((now) => onLine(now, look));
    return () => {
      live = false;
    };
  }, [ayahs, layouts, surah, ayah, word, onLine]);

  const blockRef = useCallback(
    (key: number) => (node: TextInstance | null) => {
      if (node) blocks.current.set(key, node);
      else blocks.current.delete(key);
    },
    []
  );
  const onBlockLayout = useCallback(
    (key: number) => (e: TextLayoutEvent) => {
      const next = e.nativeEvent.lines.map(({ text, y, height }) => ({ text, y, height }));
      lines.current.set(key, next);
      if (key === recited.current) setLayouts((count) => count + 1);
    },
    []
  );
  return { blockRef, onBlockLayout };
};

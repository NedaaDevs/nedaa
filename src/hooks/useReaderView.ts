import { useState } from "react";
import { useWindowDimensions } from "react-native";

import type { ReaderView } from "@/enums/quranReader";
import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import { useScreenReader } from "@/hooks/useScreenReader";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";
import { isLargeText, suggestReaderView } from "@/utils/readerViewSuggestion";

/** The reader's view, and the first open's choice of it. */
export const useReaderView = () => {
  const stored = useQuranReaderStore((s) => s.view);
  const setView = useQuranReaderStore((s) => s.setView);
  const hydrated = usePersistHydrated(useQuranReaderStore.persist);
  const { fontScale } = useWindowDimensions();
  const screenReader = useScreenReader();
  const appTextSize = usePreferencesStore((s) => s.textSize);
  const [picked, setPicked] = useState<ReaderView | null>(null);
  const [held, setHeld] = useState<ReaderView | null>(null);

  const choosing = hydrated && stored === null;
  const live = suggestReaderView({ fontScale, screenReader, appTextSize });
  // From the saved view's read until a view is kept, the suggestion holds,
  // so a text size change never moves the selection under the finger.
  if (choosing && held === null) setHeld(live);
  if (!choosing && held !== null) setHeld(null);
  const suggested = held ?? live;
  // The chooser's selection, shown on the reader behind it until kept.
  const selected = picked ?? suggested;
  return {
    view: stored ?? selected,
    /** The saved view is read; until then the view is only a guess. */
    ready: hydrated,
    /** No view is kept yet, or the saved one is not read. */
    pending: !hydrated || stored === null,
    largeText: isLargeText({ fontScale, appTextSize }),
    suggested,
    selected,
    choosing,
    pick: setPicked,
    keep: () => setView(selected),
  };
};

export type ReaderViewChoice = ReturnType<typeof useReaderView>;

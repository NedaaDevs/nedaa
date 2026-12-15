import { useRef, useState } from "react";
import type { ViewInstance } from "react-native";

import GoToSheet from "@/components/quran/engine/chrome/GoToSheet";
import type { QuranThemeType } from "@/enums/quran";

/** The Go to sheet a reader view opens from its title. */
export const useGoToSheet = (
  quranTheme: QuranThemeType,
  onGoTo: (page: number, enginePage?: number) => void
) => {
  const [open, setOpen] = useState(false);
  // The title that opens the sheet; a screen reader returns to it on close.
  const opener = useRef<ViewInstance>(null);
  const sheet = (
    <GoToSheet
      open={open}
      quranTheme={quranTheme}
      onJump={onGoTo}
      onClose={() => setOpen(false)}
      opener={opener}
    />
  );
  return { open, show: () => setOpen(true), opener, sheet };
};

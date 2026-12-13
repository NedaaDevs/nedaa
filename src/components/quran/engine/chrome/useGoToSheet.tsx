import { useState } from "react";

import GoToSheet from "@/components/quran/engine/chrome/GoToSheet";
import type { QuranThemeType } from "@/enums/quran";

/** The Go to sheet a reader view opens from its title. */
export const useGoToSheet = (quranTheme: QuranThemeType, onGoTo: (page: number) => void) => {
  const [open, setOpen] = useState(false);
  const sheet = (
    <GoToSheet open={open} quranTheme={quranTheme} onJump={onGoTo} onClose={() => setOpen(false)} />
  );
  return { open, show: () => setOpen(true), sheet };
};

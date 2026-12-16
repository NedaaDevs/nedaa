import type { ReactNode } from "react";

import type { AyahJump, PagePress } from "@/components/quran/engine/sheet/pagePress";
import type { QuranThemeType } from "@/enums/quran";
import type { ReaderView } from "@/enums/quranReader";

type PressSheetModule = typeof import("@/components/quran/engine/sheet/EnginePressSheet");

// A long-press loads the sheet and its audio code on demand.
export const showPressSheet = (
  press: PagePress,
  pageTheme: QuranThemeType,
  close: () => void,
  reader: { onGoTo: (jump: AyahJump) => void; view?: ReaderView }
): ReactNode => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sheet: PressSheetModule = require("@/components/quran/engine/sheet/EnginePressSheet");
  const { default: EnginePressSheet } = sheet;
  return (
    <EnginePressSheet
      press={press}
      quranTheme={pageTheme}
      onClose={close}
      onGoTo={reader.onGoTo}
      view={reader.view}
    />
  );
};

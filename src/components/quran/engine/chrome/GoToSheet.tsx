import type { RefObject } from "react";
import type { ViewInstance } from "react-native";

import { BrowseIndex } from "@/app/quran-browse";
import ContinueReadingCard from "@/components/quran/engine/chrome/ContinueReadingCard";
import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { ReaderSheetSize } from "@/enums/quranReader";
import type { QuranThemeType } from "@/enums/quran";

type GoToSheetProps = {
  open: boolean;
  quranTheme: QuranThemeType;
  /** The stored page of the chosen place; the saved place adds its engine page. */
  onJump: (page: number, enginePage?: number) => void;
  onClose: () => void;
  /** Where a screen reader goes back to once the sheet closes. */
  opener?: RefObject<ViewInstance | null>;
};

/** Go to: the reader's index of surahs, juz, hizb and pages, in a sheet. */
const GoToSheet = ({ open, quranTheme, onJump, onClose, opener }: GoToSheetProps) => {
  const jump = (page: number, enginePage?: number) => {
    onJump(page, enginePage);
    onClose();
  };

  return (
    <ReaderBottomSheet
      open={open}
      onClose={onClose}
      quranTheme={quranTheme}
      size={ReaderSheetSize.TALL}
      name="goTo"
      modal
      finalFocus={opener}>
      <PaperTheme quranTheme={quranTheme}>
        <BrowseIndex onNavigate={jump} inSheet header={<ContinueReadingCard onOpen={jump} />} />
      </PaperTheme>
    </ReaderBottomSheet>
  );
};

export default GoToSheet;

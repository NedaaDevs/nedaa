import { BrowseIndex } from "@/app/quran-browse";
import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { ReaderSheetSize } from "@/enums/quranReader";
import type { QuranThemeType } from "@/enums/quran";

type GoToSheetProps = {
  open: boolean;
  quranTheme: QuranThemeType;
  /** The stored page of the chosen surah, juz, hizb or page. */
  onJump: (page: number) => void;
  onClose: () => void;
};

/** Go to: the reader's index of surahs, juz, hizb and pages, in a sheet. */
const GoToSheet = ({ open, quranTheme, onJump, onClose }: GoToSheetProps) => {
  const jump = (page: number) => {
    onJump(page);
    onClose();
  };

  return (
    <ReaderBottomSheet
      open={open}
      onClose={onClose}
      quranTheme={quranTheme}
      size={ReaderSheetSize.TALL}
      name="goTo">
      <PaperTheme quranTheme={quranTheme}>
        <BrowseIndex onNavigate={jump} inSheet />
      </PaperTheme>
    </ReaderBottomSheet>
  );
};

export default GoToSheet;

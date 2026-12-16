import EngineAyahSheet from "@/components/quran/engine/sheet/EngineAyahSheet";
import EngineSurahSheet from "@/components/quran/engine/sheet/EngineSurahSheet";
import {
  PAGE_PRESS,
  type AyahJump,
  type PagePress,
} from "@/components/quran/engine/sheet/pagePress";
import type { QuranThemeType } from "@/enums/quran";
import type { ReaderView } from "@/enums/quranReader";

type Props = {
  press: PagePress;
  quranTheme: QuranThemeType;
  onClose: () => void;
  // Opens the engine page that prints another ayah.
  onGoTo?: (jump: AyahJump) => void;
  view?: ReaderView;
};

// The sheet a long-press opens: the ayah's actions, or the surah's card.
const EnginePressSheet = ({ press, quranTheme, onClose, onGoTo, view }: Props) =>
  press.kind === PAGE_PRESS.SURAH ? (
    <EngineSurahSheet
      key={press.surah}
      surah={press.surah}
      quranTheme={quranTheme}
      onClose={onClose}
    />
  ) : (
    <EngineAyahSheet
      // A new ayah is a new sheet, so its reads start fresh.
      key={`${press.surah}:${press.ayah}:${press.word ?? ""}`}
      target={press}
      quranTheme={quranTheme}
      onClose={onClose}
      onGoTo={onGoTo}
      view={view}
    />
  );

export default EnginePressSheet;

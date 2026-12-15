import { useRef, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { HostInstance } from "react-native";

import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import EngineDevSection from "@/components/quran/engine/settings/EngineDevSection";
import MutashabihatRow from "@/components/quran/engine/settings/MutashabihatRow";
import PageColourRow from "@/components/quran/engine/settings/PageColourRow";
import ReaderViewRow from "@/components/quran/engine/settings/ReaderViewRow";
import ReadingRow from "@/components/quran/engine/settings/ReadingRow";
import TajweedRow from "@/components/quran/engine/settings/TajweedRow";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { ReaderSheetSize } from "@/enums/quranReader";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useReaderPage } from "@/hooks/useReaderPage";

type EngineSettingsSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Gets the screen reader back once the sheet closes: its opener. */
  finalFocus?: RefObject<HostInstance | null>;
};

// Reads its colours inside the page's theme; the sheet closes with the engine.
const SheetDevSection = ({ onClose }: { onClose: () => void }) => (
  <EngineDevSection chrome={useQuranChromeColors()} onSwitchedOff={onClose} />
);

/** The new reader's settings: its view, the page, then how it reads. */
const EngineSettingsSheet = ({ open, onClose, finalFocus }: EngineSettingsSheetProps) => {
  const { t } = useTranslation();
  const title = useRef<HostInstance>(null);
  // The sheet wears the page it changes, its text included.
  const quranTheme = useReaderPage().theme;
  return (
    <ReaderBottomSheet
      open={open}
      onClose={onClose}
      quranTheme={quranTheme}
      name="settings"
      modal
      initialFocus={title}
      finalFocus={finalFocus}
      size={ReaderSheetSize.FIT_THEN_SCROLL}>
      <PaperTheme quranTheme={quranTheme}>
        <VStack gap="$5" paddingTop="$2">
          <Text ref={title} size="lg" fontWeight="700" color="$fg" accessibilityRole="header">
            {t("quran.settings.title")}
          </Text>
          <Section title={t("quran.reader.view.title")}>
            <ReaderViewRow />
          </Section>
          <Section title={t("quran.display.page")}>
            <PageColourRow />
          </Section>
          <Section title={t("quran.display.reading")}>
            <ReadingRow />
            <TajweedRow />
            <MutashabihatRow />
          </Section>
          {__DEV__ ? <SheetDevSection onClose={onClose} /> : null}
        </VStack>
      </PaperTheme>
    </ReaderBottomSheet>
  );
};

export default EngineSettingsSheet;

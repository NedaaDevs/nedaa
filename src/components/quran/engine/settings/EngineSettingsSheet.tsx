import { useTranslation } from "react-i18next";

import EngineDevSection from "@/components/quran/engine/settings/EngineDevSection";
import PageColourRow from "@/components/quran/engine/settings/PageColourRow";
import ReaderViewRow from "@/components/quran/engine/settings/ReaderViewRow";
import ReadingRow from "@/components/quran/engine/settings/ReadingRow";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useQuranChromeColors } from "@/hooks/useQuranChromeColors";
import { useReaderPage } from "@/hooks/useReaderPage";

type EngineSettingsSheetProps = { open: boolean; onClose: () => void };

/** The new reader's settings: its view, the page, then how it reads. */
const EngineSettingsSheet = ({ open, onClose }: EngineSettingsSheetProps) => {
  const { t } = useTranslation();
  // The sheet wears the page it changes.
  const quranTheme = useReaderPage().theme;
  const chrome = useQuranChromeColors();
  return (
    <ReaderBottomSheet open={open} onClose={onClose} quranTheme={quranTheme} name="settings">
      <VStack gap="$5" paddingTop="$2">
        <Text size="lg" fontWeight="700" color="$fg" accessibilityRole="header">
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
        </Section>
        {__DEV__ ? <EngineDevSection chrome={chrome} /> : null}
      </VStack>
    </ReaderBottomSheet>
  );
};

export default EngineSettingsSheet;

import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { RETURN_ICON } from "@/components/quran/engine/chrome/ReturnPill";
import ReaderIcon from "@/components/quran/ReaderIcon";
import { Card } from "@/components/ui/card";
import { ICON_SIZES } from "@/components/ui/icon/sizing";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { useRTL } from "@/contexts/RTLContext";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { EngineData } from "@/services/quran-engine/engineData";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { storedPageOf } from "@/utils/mushafAddress";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

type ContinueReadingCardProps = {
  // Opens the reader at a stored page of its edition, on this engine page.
  onOpen: (page: number, enginePage: number) => void;
};

/** The saved reading place, one tap from being read again. */
const ContinueReadingCard = ({ onOpen }: ContinueReadingCardProps) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const accent = useThemeColor("$accentText");
  const lastRead = useQuranReaderStore((s) => s.lastRead);
  const version = useQuranStore((s) => s.currentVersion);
  const index = useSyncExternalStore(EngineData.subscribe, getEnginePageIndex);
  const page = lastRead && index?.pageOf(lastRead.surah, lastRead.ayah);
  if (!lastRead || !index || !page) return null;

  const words = {
    surah: localizedSurahName(lastRead.surah),
    page: formatNumberToLocale(String(page)),
  };
  return (
    // A flat accent wash sets the way back apart from the lists below it.
    <Card.Pressable
      variant="panel"
      backgroundColor="$accentTint"
      onPress={() => onOpen(storedPageOf(index, lastRead, version) ?? page, page)}
      accessibilityRole="button"
      accessibilityLabel={t("quran.continue.pill", words)}
      accessibilityHint={t("a11y.quran.continueReadingHint")}>
      <HStack alignItems="center" gap="$group">
        <ReaderIcon {...RETURN_ICON.PLACE} size={ICON_SIZES.md} color={accent} />
        <VStack flex={1}>
          <Text size="sm" color="$muted">
            {t("quran.continue.title")}
          </Text>
          <Text fontWeight="600" color="$accentText" numberOfLines={1}>
            {t("quran.continue.place", words)}
          </Text>
        </VStack>
        <ReaderIcon
          sf={isRTL ? "chevron.left" : "chevron.right"}
          lucide={isRTL ? ChevronLeft : ChevronRight}
          size={ICON_SIZES.sm}
          color={accent}
        />
      </HStack>
    </Card.Pressable>
  );
};

export default ContinueReadingCard;

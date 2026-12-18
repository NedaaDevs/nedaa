import { ChevronLeft, ChevronRight, Search } from "lucide-react-native";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { ViewInstance } from "react-native";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";

import ReaderBarButton from "@/components/quran/ReaderBarButton";
import ReaderIcon from "@/components/quran/ReaderIcon";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { useRTL } from "@/contexts/RTLContext";
import { surahForPage } from "@/services/quran-engine/engineAtlas";
import { juzForPage } from "@/utils/juz";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

const ICON_SIZE = 22;

type TopBarProps = {
  page: number;
  onBack: () => void;
  onGoTo: () => void;
  onSearch?: () => void;
  searchRef?: RefObject<ViewInstance | null>;
  titleTestID: string;
  /** The title's view, for a sheet to hand reader focus back to. */
  titleRef?: RefObject<ViewInstance | null>;
};

/** Back, the page's surah and place (which opens Go to), and Search. */
export const TopBarRow = ({
  page,
  onBack,
  onGoTo,
  onSearch,
  searchRef,
  titleTestID,
  titleRef,
}: TopBarProps) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const ink = useThemeColor("$fg");
  const surah = localizedSurahName(surahForPage(page));
  const place = {
    juz: formatNumberToLocale(String(juzForPage(page))),
    page: formatNumberToLocale(String(page)),
  };

  return (
    <HStack alignItems="center" gap="$tight" padding="$tight">
      <ReaderBarButton onPress={onBack} label={t("common.back")}>
        <ReaderIcon
          sf={isRTL ? "chevron.right" : "chevron.left"}
          lucide={isRTL ? ChevronRight : ChevronLeft}
          size={ICON_SIZE}
          color={ink}
        />
      </ReaderBarButton>
      <Pressable
        ref={titleRef}
        testID={titleTestID}
        onPress={onGoTo}
        accessibilityRole="button"
        accessibilityLabel={t("a11y.quran.chromeTitle", { surah, ...place })}
        accessibilityHint={t("a11y.quran.chromeTitleHint")}
        flex={1}
        alignItems="center"
        justifyContent="center">
        <VStack alignItems="center">
          <Text size="md" fontWeight="600" color="$fg" numberOfLines={1}>
            {surah}
          </Text>
          <Text size="xs" color="$muted" numberOfLines={1}>
            {t("quran.reader.chrome.place", place)}
          </Text>
        </VStack>
      </Pressable>
      {onSearch ? (
        <ReaderBarButton ref={searchRef} onPress={onSearch} label={t("a11y.quran.chromeSearch")}>
          <ReaderIcon sf="magnifyingglass" lucide={Search} size={ICON_SIZE} color={ink} />
        </ReaderBarButton>
      ) : (
        <VStack width="$target" />
      )}
    </HStack>
  );
};

/** The top bar as a floating card. */
const TopBar = (props: TopBarProps) => (
  <Material material={MATERIAL.BAR} radius="$card" ring>
    <TopBarRow {...props} />
  </Material>
);

export default TopBar;

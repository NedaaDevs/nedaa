import { type RefObject, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { HostInstance } from "react-native";

import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import MushafPicture, { MUSHAF_PICTURE } from "@/components/quran/engine/settings/MushafPicture";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { Card } from "@/components/ui/card";
import { ChoiceCheck } from "@/components/ui/choice-row";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ENGINE_MUSHAF_COPY } from "@/constants/EngineMushafs";
import { type EngineMushaf, ReaderSheetSize } from "@/enums/quranReader";
import type { EngineMushafChoice } from "@/hooks/useEngineMushafs";
import { useMushafDetail } from "@/hooks/useMushafDetail";
import { useReaderPage } from "@/hooks/useReaderPage";

export const COMPARE_PART = { PAGES: "mushaf-compare-pages" } as const;

type PageChoiceProps = { choice: EngineMushafChoice; detail: string; onPress: () => void };

const PageChoice = ({ choice: { mushaf, chosen }, detail, onPress }: PageChoiceProps) => {
  const { t } = useTranslation();
  const name = t(ENGINE_MUSHAF_COPY[mushaf].name);
  return (
    <Card.Pressable
      flex={1}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: chosen }}
      accessibilityLabel={t("a11y.join", { first: name, second: detail })}
      padding="$2.5"
      gap="$2.5"
      borderWidth={1}
      borderColor={chosen ? "$accent" : "transparent"}
      backgroundColor={chosen ? "$accentSoft" : "$surfaceGlass"}
      pressStyle={{ opacity: 1 }}>
      <MushafPicture mushaf={mushaf} kind={MUSHAF_PICTURE.PAGE} />
      <VStack gap="$0.5">
        <HStack gap="$2" alignItems="flex-start">
          <Text flex={1} size="md" fontWeight="600" color="$fg">
            {name}
          </Text>
          <ChoiceCheck selected={chosen} />
        </HStack>
        <Text size="helper" typography="helper" fontWeight="500" color="$muted">
          {detail}
        </Text>
      </VStack>
    </Card.Pressable>
  );
};

type Props = {
  mushafs: readonly EngineMushafChoice[];
  choose: (mushaf: EngineMushaf) => void;
  open: boolean;
  onClose: () => void;
  finalFocus?: RefObject<HostInstance | null>;
};

/** The same page in each mushaf, side by side; a tap takes one. */
const MushafCompareSheet = ({ mushafs, choose, open, onClose, finalFocus }: Props) => {
  const { t } = useTranslation();
  const title = useRef<HostInstance>(null);
  const quranTheme = useReaderPage().theme;
  const detailOf = useMushafDetail(mushafs);
  return (
    <ReaderBottomSheet
      open={open}
      onClose={onClose}
      quranTheme={quranTheme}
      name="mushaf-compare"
      modal
      capped
      initialFocus={title}
      finalFocus={finalFocus}
      size={ReaderSheetSize.FIT_THEN_SCROLL}>
      <PaperTheme quranTheme={quranTheme}>
        <VStack gap="$4" paddingTop="$2">
          <VStack gap="$tight">
            <Text ref={title} size="lg" fontWeight="700" color="$fg" accessibilityRole="header">
              {t("quran.mushaf.compare")}
            </Text>
            <Text size="md" color="$muted">
              {t("quran.mushaf.compareLine")}
            </Text>
          </VStack>
          <HStack
            testID={COMPARE_PART.PAGES}
            gap="$3"
            accessibilityRole="radiogroup"
            accessibilityLabel={t("quran.mushaf.title")}>
            {mushafs.map((choice) => (
              <PageChoice
                key={choice.mushaf}
                choice={choice}
                detail={detailOf(choice)}
                onPress={() => choose(choice.mushaf)}
              />
            ))}
          </HStack>
        </VStack>
      </PaperTheme>
    </ReaderBottomSheet>
  );
};

export default MushafCompareSheet;

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import DhikrWord from "@/components/alarm/challenges/DhikrWord";
import QuranVerse from "@/components/quran/QuranVerse";
import { AppLocale } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import type { DuaContent } from "@/types/umrah";

/** What the card shows under the Arabic for a reader of another language. */
const DUA_PANEL = {
  MEANING: "meaning",
  PRONUNCIATION: "pronunciation",
  SOURCE: "source",
} as const;
type DuaPanel = (typeof DUA_PANEL)[keyof typeof DUA_PANEL];
const DUA_PANELS = Object.values(DUA_PANEL);

const PANEL_LABEL = {
  [DUA_PANEL.MEANING]: "umrah.dua.meaning",
  [DUA_PANEL.PRONUNCIATION]: "umrah.dua.pronunciation",
  [DUA_PANEL.SOURCE]: "umrah.dua.source",
} as const satisfies Record<DuaPanel, string>;

/** The du'a's size and a line box that clears its tashkeel. */
const DUA_TYPE = { fontSize: 25, lineHeight: 52 };

type Props = { dua: DuaContent };

/** A du'a in Arabic, with its source; other languages switch to its meaning. */
export const UmrahDuaCard = ({ dua }: Props) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const [panel, setPanel] = useState<DuaPanel>(DUA_PANEL.MEANING);
  const arabic = locale === AppLocale.AR;

  const narration = dua.narrationKey ? (
    <Text size="sm" typography="body" color="$muted">
      {t(dua.narrationKey)}
    </Text>
  ) : null;

  return (
    <VStack
      gap="$3"
      padding="$group"
      borderRadius="$card"
      borderWidth={1.5}
      borderColor="$border"
      backgroundColor="$surface">
      {dua.repeatCount ? (
        <Text size="helper" typography="helper" color="$muted">
          {t("umrah.dua.repeat", { count: dua.repeatCount })}
        </Text>
      ) : null}
      {dua.verse ? (
        <QuranVerse verse={dua.verse} typed={dua.arabic} size="headline" color="$fg" selectable />
      ) : (
        <DhikrWord type={DUA_TYPE} textAlign="center" selectable>
          {dua.arabic}
        </DhikrWord>
      )}
      {arabic ? (
        <VStack gap="$1.5">
          <Text size="sm" typography="body" color="$muted">
            {t("umrah.dua.sourceLine", { source: t(dua.source) })}
          </Text>
          {narration}
        </VStack>
      ) : (
        <VStack gap="$3">
          <SegmentedChoice
            options={DUA_PANELS}
            value={panel}
            onChange={setPanel}
            accessibilityLabel={t("umrah.dua.details")}
            label={(option) => t(PANEL_LABEL[option])}
          />
          {panel === DUA_PANEL.MEANING ? (
            <Text size="md" typography="body" color="$fg" selectable>
              {dua.translation[locale] ?? dua.translation.en}
            </Text>
          ) : panel === DUA_PANEL.PRONUNCIATION ? (
            <Text size="md" typography="body" color="$fg" selectable>
              {dua.transliteration[locale] ?? dua.transliteration.en}
            </Text>
          ) : (
            <VStack gap="$1.5">
              <Text size="md" typography="body" color="$fg">
                {t(dua.source)}
              </Text>
              {narration}
            </VStack>
          )}
        </VStack>
      )}
    </VStack>
  );
};

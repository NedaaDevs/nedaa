import { memo } from "react";
import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { Trash2, X } from "lucide-react-native";

import { DownloadControl } from "@/components/quran/listen/DownloadControl";
import { DownloadStateLine } from "@/components/quran/listen/DownloadStateLine";
import { SurahMedallion } from "@/components/quran/listen/SurahMedallion";
import { SurahName } from "@/components/quran/listen/SurahName";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  QURAN_LISTEN_SIZE,
  SURAH_DOWNLOAD_STATE,
  type SurahDownloadState,
} from "@/constants/QuranListen";
import type { QuranRecitation } from "@/types/quran-audio";
import { downloadKey, useQuranDownloadStore } from "@/stores/quranDownload";
import { formatFileSizeLocale, formatNumberToLocale } from "@/utils/number";
import { downloadStateLine, joinSpoken, spokenSize } from "@/utils/quranListen";
import { localizedSurahName } from "@/utils/surahName";

const ACTION_ICON = 20;

type RowAction = (recitation: QuranRecitation, surah: number) => void;

type Props = {
  recitation: QuranRecitation;
  surah: number;
  sizeBytes: number;
  state: SurahDownloadState;
  /** The voice the file is in, when the list mixes voices. */
  voice?: string;
  // Stable across renders, so the memo holds while other rows change.
  onDownload: RowAction;
  onPause: RowAction;
  onDelete: RowAction;
  /** Drops a paused or failed transfer and its partial file. */
  onDiscard: RowAction;
};

/** A surah in Downloads: a transfer and its control, or a file to delete. */
const DownloadRowBase = ({
  recitation,
  surah,
  sizeBytes,
  state,
  voice,
  onDownload,
  onPause,
  onDelete,
  onDiscard,
}: Props) => {
  const { t } = useTranslation();
  // Only this row redraws as its transfer moves.
  const fraction = useQuranDownloadStore((s) => s.progress[downloadKey(recitation.id, surah)]);
  const name = localizedSurahName(surah);
  const saved = state === SURAH_DOWNLOAD_STATE.DONE;
  const transfer = downloadStateLine(t, state, fraction);
  const size = sizeBytes > 0 ? formatFileSizeLocale(sizeBytes, t) : null;
  const spokenBytes = sizeBytes > 0 ? spokenSize(t, sizeBytes) : null;
  const deleteLabel = joinSpoken(t, [t("a11y.quran.listen.deleteSurah", { name }), spokenBytes]);
  const stopped = state === SURAH_DOWNLOAD_STATE.PAUSED || state === SURAH_DOWNLOAD_STATE.FAILED;
  const number = t("a11y.quran.listen.surahNumber", {
    number: formatNumberToLocale(String(surah)),
  });

  return (
    <HStack
      minHeight={QURAN_LISTEN_SIZE.DOWNLOAD_ROW_MIN_HEIGHT}
      alignItems="center"
      gap="$3"
      borderBottomWidth={StyleSheet.hairlineWidth}
      borderColor="$hairline">
      {/* The label below says the number. */}
      <HStack accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SurahMedallion surah={surah} />
      </HStack>
      <VStack
        flex={1}
        minWidth={0}
        accessible
        accessibilityLabel={joinSpoken(t, [name, number, voice, size, transfer?.spoken])}>
        <SurahName name={name} size="md" />
        {voice ? (
          <Text size="helper" color="$mutedSky" numberOfLines={1}>
            {voice}
          </Text>
        ) : null}
        {size ? (
          <Text size="helper" color="$mutedSky" numberOfLines={1} numeric>
            {size}
          </Text>
        ) : null}
        {transfer ? <DownloadStateLine state={state} line={transfer.line} /> : null}
      </VStack>
      {saved ? (
        <Pressable
          onPress={() => onDelete(recitation, surah)}
          width="$target"
          height="$target"
          alignItems="center"
          justifyContent="center"
          borderRadius="$pill"
          pressStyle={{ backgroundColor: "$pressed" }}
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}>
          <Icon as={Trash2} size={ACTION_ICON} color="$fg" />
        </Pressable>
      ) : (
        <DownloadControl
          state={state}
          fraction={fraction}
          name={name}
          sizeBytes={sizeBytes}
          showDoneMark={false}
          onDownload={() => onDownload(recitation, surah)}
          onPause={() => onPause(recitation, surah)}
        />
      )}
      {stopped ? (
        <Pressable
          onPress={() => onDiscard(recitation, surah)}
          width="$target"
          height="$target"
          alignItems="center"
          justifyContent="center"
          borderRadius="$pill"
          pressStyle={{ backgroundColor: "$pressed" }}
          accessibilityRole="button"
          accessibilityLabel={t("a11y.quran.listen.discardSurahDownload", { name })}>
          <Icon as={X} size={ACTION_ICON} color="$mutedSky" />
        </Pressable>
      ) : null}
    </HStack>
  );
};

export const DownloadRow = memo(DownloadRowBase);

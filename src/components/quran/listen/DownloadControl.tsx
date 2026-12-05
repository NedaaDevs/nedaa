import { useTranslation } from "react-i18next";
import { CheckCircle2, Clock, Download, Pause, RotateCcw } from "lucide-react-native";

import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Ring } from "@/components/ui/ring";
import { VStack } from "@/components/ui/vstack";
import {
  QURAN_LISTEN_TEST_ID,
  SURAH_DOWNLOAD_STATE,
  type SurahDownloadState,
} from "@/constants/QuranListen";
import { formatNumberToLocale } from "@/utils/number";
import { canStartDownload, downloadSpokenLabel, wholePercent } from "@/utils/quranListen";

/** The icon a download control draws on its own. */
const ICON = 22;
/** The icon drawn inside the progress ring. */
const RING_ICON = 14;

type Props = {
  state: SurahDownloadState;
  /** 0-1 while a transfer runs or holds a resume point. */
  fraction?: number;
  /** The surah's name, so each control's spoken label is unique in the list. */
  name: string;
  sizeBytes: number;
  /** A downloaded surah draws no mark while the list shows only those. */
  showDoneMark: boolean;
  onDownload: () => void;
  onPause: () => void;
};

/** A row's download control: start, pause, resume, retry, or a saved mark. */
export const DownloadControl = ({
  state,
  fraction,
  name,
  sizeBytes,
  showDoneMark,
  onDownload,
  onPause,
}: Props) => {
  const { t } = useTranslation();
  const percent = formatNumberToLocale(String(wholePercent(fraction)));

  if (state === SURAH_DOWNLOAD_STATE.DONE) {
    if (!showDoneMark) return null;
    return (
      <VStack
        testID={QURAN_LISTEN_TEST_ID.ON_DEVICE_MARK}
        width="$target"
        height="$target"
        alignItems="center"
        justifyContent="center"
        // The row's label already says the surah is on this device.
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Icon as={CheckCircle2} size={ICON} color="$fg" />
      </VStack>
    );
  }

  const running = state === SURAH_DOWNLOAD_STATE.DOWNLOADING;
  const paused = state === SURAH_DOWNLOAD_STATE.PAUSED;
  const failed = state === SURAH_DOWNLOAD_STATE.FAILED;
  const waiting =
    state === SURAH_DOWNLOAD_STATE.WAITING || state === SURAH_DOWNLOAD_STATE.WAITING_WIFI;
  // A paused surah's fraction is lost on relaunch; its ring then shows no amount.
  const known = fraction !== undefined;
  const spokenLabel = (): string => {
    if (running) return t("a11y.quran.listen.pauseSurahDownload", { name, percent });
    if (waiting) return t("a11y.quran.listen.cancelWaitingSurah", { name });
    if (failed) return t("a11y.quran.listen.retrySurahDownload", { name });
    if (paused && known) return t("a11y.quran.listen.resumeSurahDownload", { name, percent });
    if (paused) return t("a11y.quran.listen.resumeSurahDownloadNoPercent", { name });
    return downloadSpokenLabel(t, name, sizeBytes);
  };

  return (
    <Pressable
      testID={QURAN_LISTEN_TEST_ID.DOWNLOAD}
      // A tap on a running or waiting surah stops it; a waiting one leaves the queue.
      onPress={canStartDownload(state) ? onDownload : onPause}
      width="$target"
      height="$target"
      borderRadius="$pill"
      alignItems="center"
      justifyContent="center"
      pressStyle={{ backgroundColor: "$pressed" }}
      accessibilityRole="button"
      accessibilityLabel={spokenLabel()}>
      {running || (paused && known) ? (
        <VStack alignItems="center" justifyContent="center">
          <Ring
            progress={fraction ?? 0}
            size="download"
            color="$accent"
            track={paused ? "$handle" : "$track"}
            dashed={paused}
          />
          <VStack position="absolute">
            <Icon as={running ? Pause : Download} size={RING_ICON} color="$fg" />
          </VStack>
        </VStack>
      ) : waiting ? (
        <VStack alignItems="center" justifyContent="center">
          <Ring progress={0} size="download" color="$accent" track="$handle" dashed />
          <VStack position="absolute">
            <Icon as={Clock} size={RING_ICON} color="$fg" />
          </VStack>
        </VStack>
      ) : (
        <Icon as={failed ? RotateCcw : Download} size={ICON} color="$fg" />
      )}
    </Pressable>
  );
};

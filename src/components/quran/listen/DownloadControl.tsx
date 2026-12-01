import { useTranslation } from "react-i18next";
import { CheckCircle2, Download, Pause } from "lucide-react-native";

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
import { spokenMegabytes, wholePercent } from "@/utils/quranListen";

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

/** A row's download target: start, pause, resume, or the on-device mark. */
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
  // A paused surah's fraction is lost on relaunch; its ring then shows no amount.
  const known = fraction !== undefined;
  const label = running
    ? t("a11y.quran.listen.pauseSurahDownload", { name, percent })
    : paused
      ? known
        ? t("a11y.quran.listen.resumeSurahDownload", { name, percent })
        : t("a11y.quran.listen.resumeSurahDownloadNoPercent", { name })
      : sizeBytes > 0
        ? t("a11y.quran.listen.downloadSurahNamed", {
            name,
            size: formatNumberToLocale(String(spokenMegabytes(sizeBytes))),
          })
        : t("a11y.quran.listen.downloadSurahUnsized", { name });

  return (
    <Pressable
      testID={QURAN_LISTEN_TEST_ID.DOWNLOAD}
      onPress={running ? onPause : onDownload}
      width="$target"
      height="$target"
      borderRadius="$pill"
      alignItems="center"
      justifyContent="center"
      pressStyle={{ backgroundColor: "$pressed" }}
      accessibilityRole="button"
      accessibilityLabel={label}>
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
      ) : (
        <Icon as={Download} size={ICON} color="$fg" />
      )}
    </Pressable>
  );
};

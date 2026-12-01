import { memo, useEffect } from "react";
import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Pause } from "lucide-react-native";

import { DownloadControl } from "@/components/quran/listen/DownloadControl";
import { SurahMedallion } from "@/components/quran/listen/SurahMedallion";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { ScreenContent } from "@/components/ui/screen-content";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import {
  PLAYING_TINT_FADE_MS,
  QURAN_LISTEN_SIZE,
  QURAN_LISTEN_TEST_ID,
  SURAH_DOWNLOAD_STATE,
  type SurahDownloadState,
} from "@/constants/QuranListen";
import { RevelationPlace } from "@/enums/quran";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { formatFileSizeLocale, formatNumberToLocale } from "@/utils/number";
import { formatPlaybackTime } from "@/utils/playbackTime";
import { spokenMegabytes, wholePercent } from "@/utils/quranListen";
import { localizedSurahName, metadataFontFamily } from "@/utils/surahName";

/** The state line's icon. */
const STATE_ICON = 15;
/** Arabic surah names in the Quran font read small at the Latin size. */
const SCRIPT_NAME_SIZE = 22;

/** The surah in the mini player, as this row shows it. */
export type RowPlayback = {
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
};

type Props = {
  surah: number;
  ayahCount?: number;
  revelationPlace?: RevelationPlace;
  sizeBytes: number;
  downloadState: SurahDownloadState;
  downloadFraction?: number;
  /** Set only on the surah the player holds. */
  playback: RowPlayback | null;
  showDoneMark: boolean;
  onPress: (surah: number) => void;
  onDownload: (surah: number) => void;
  onPause: (surah: number) => void;
  /** Opens the row's other actions; long press and the screen reader share it. */
  onActions: (surah: number) => void;
  /** Asks to delete a saved surah; a screen reader action on that row. */
  onDelete: (surah: number) => void;
};

const ROW_ACTION = { ACTIONS: "longpress", DELETE: "delete" } as const;

/** Three bars beside the playing surah's line. */
const PlayingBars = () => (
  <HStack alignItems="flex-end" gap={2} height={STATE_ICON} aria-hidden>
    {[0.6, 1, 0.75].map((share) => (
      <VStack
        key={share}
        width={3}
        height={STATE_ICON * share}
        borderRadius="$pill"
        backgroundColor="$accent"
      />
    ))}
  </HStack>
);

const SurahListRowBase = ({
  surah,
  ayahCount,
  revelationPlace,
  sizeBytes,
  downloadState,
  downloadFraction,
  playback,
  showDoneMark,
  onPress,
  onDownload,
  onPause,
  onActions,
  onDelete,
}: Props) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const tint = useThemeColor("$accentTint");
  const scriptFont = metadataFontFamily();
  const name = localizedSurahName(surah);
  const current = playback !== null;

  // The playing tint fades in; Reduce Motion sets it at once.
  const tintOpacity = useSharedValue(current ? 1 : 0);
  useEffect(() => {
    const target = current ? 1 : 0;
    tintOpacity.set(reduceMotion ? target : withTiming(target, { duration: PLAYING_TINT_FADE_MS }));
  }, [current, reduceMotion, tintOpacity]);
  const tintStyle = useAnimatedStyle(() => ({ opacity: tintOpacity.get() }));

  const place = revelationPlace
    ? t(revelationPlace === RevelationPlace.MAKKAH ? "quran.surah.makki" : "quran.surah.madani")
    : null;
  const ayahs = ayahCount ? t("quran.surah.ayahCount", { count: ayahCount }) : null;
  const size = sizeBytes > 0 ? formatFileSizeLocale(sizeBytes, t) : null;
  const meta = [place, ayahs, size].filter(Boolean).join(" · ");

  const percent = formatNumberToLocale(String(wholePercent(downloadFraction)));

  // Under the meta: playback first, then a transfer; a saved surah has none.
  const rowState = (): { line: string | null; spoken: string | null } => {
    // While the player loads, the position and length are not known yet.
    if (playback?.loading) {
      const loading = t("quran.listen.loading");
      return { line: loading, spoken: loading };
    }
    if (playback) {
      const times = {
        position: formatPlaybackTime(playback.position),
        duration: formatPlaybackTime(playback.duration),
      };
      return playback.playing
        ? {
            line: t("quran.listen.rowState.playing", times),
            spoken: t("a11y.quran.listen.state.playing"),
          }
        : {
            line: t("quran.listen.rowState.playbackPaused", times),
            spoken: t("a11y.quran.listen.state.playbackPaused"),
          };
    }
    if (downloadState === SURAH_DOWNLOAD_STATE.DOWNLOADING) {
      return {
        line: t("quran.listen.rowState.downloading", { percent }),
        spoken: t("a11y.quran.listen.state.downloading", { percent }),
      };
    }
    // After a relaunch a paused surah's fraction is not known; 0% would be false.
    if (downloadState === SURAH_DOWNLOAD_STATE.PAUSED) {
      return downloadFraction === undefined
        ? {
            line: t("quran.listen.rowState.pausedNoPercent"),
            spoken: t("a11y.quran.listen.state.pausedNoPercent"),
          }
        : {
            line: t("quran.listen.rowState.paused", { percent }),
            spoken: t("a11y.quran.listen.state.paused", { percent }),
          };
    }
    const saved = downloadState === SURAH_DOWNLOAD_STATE.DONE;
    return { line: null, spoken: saved ? t("quran.listen.onDevice") : null };
  };
  const { line: stateLine, spoken: spokenState } = rowState();

  // "Al-Kahf, surah 18, Meccan, 110 ayahs, 24 megabytes, on this device"
  const label = [
    name,
    t("a11y.quran.listen.surahNumber", { number: formatNumberToLocale(String(surah)) }),
    place,
    ayahs,
    sizeBytes > 0
      ? t("a11y.quran.listen.sizeMegabytes", {
          size: formatNumberToLocale(String(spokenMegabytes(sizeBytes))),
        })
      : null,
    spokenState,
  ]
    .filter((part): part is string => Boolean(part))
    .reduce((first, second) => t("a11y.join", { first, second }));

  return (
    <ScreenContent testID={QURAN_LISTEN_TEST_ID.ROW}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: tint }, tintStyle]}
      />
      {current ? (
        <VStack
          testID={QURAN_LISTEN_TEST_ID.EDGE_BAR}
          position="absolute"
          top={0}
          bottom={0}
          start={0}
          width={QURAN_LISTEN_SIZE.EDGE_BAR}
          backgroundColor="$accent"
        />
      ) : null}
      <HStack
        minHeight={QURAN_LISTEN_SIZE.ROW_MIN_HEIGHT}
        alignItems="center"
        gap="$1"
        borderBottomWidth={StyleSheet.hairlineWidth}
        borderColor="$hairline">
        <Pressable
          onPress={() => onPress(surah)}
          flex={1}
          minWidth={0}
          flexDirection="row"
          alignItems="center"
          gap="$3"
          paddingVertical="$1"
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t("a11y.quran.listen.playSurah")}
          accessibilityState={{ selected: current }}
          onLongPress={() => onActions(surah)}
          accessibilityActions={[
            { name: ROW_ACTION.ACTIONS, label: t("a11y.quran.listen.surahActions", { name }) },
            ...(downloadState === SURAH_DOWNLOAD_STATE.DONE
              ? [{ name: ROW_ACTION.DELETE, label: t("a11y.quran.listen.deleteSurah", { name }) }]
              : []),
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === ROW_ACTION.ACTIONS) onActions(surah);
            if (nativeEvent.actionName === ROW_ACTION.DELETE) onDelete(surah);
          }}>
          <SurahMedallion surah={surah} active={current} />
          <VStack flex={1} minWidth={0}>
            <Text
              size="lg"
              fontWeight="600"
              color="$fg"
              numberOfLines={1}
              style={
                scriptFont
                  ? { fontFamily: scriptFont, fontSize: SCRIPT_NAME_SIZE, fontWeight: "400" }
                  : undefined
              }>
              {name}
            </Text>
            {meta ? (
              <Text size="helper" color="$mutedSky" numberOfLines={1}>
                {meta}
              </Text>
            ) : null}
            {stateLine ? (
              <HStack testID={QURAN_LISTEN_TEST_ID.ROW_STATE} alignItems="center" gap="$1.5">
                {playback?.loading ? (
                  <Spinner size="small" color="$accent" />
                ) : playback?.playing ? (
                  <PlayingBars />
                ) : downloadState === SURAH_DOWNLOAD_STATE.PAUSED || playback ? (
                  <Icon as={Pause} size={STATE_ICON} color="$fg" />
                ) : null}
                <Text size="helper" fontWeight="600" color="$fg" numberOfLines={1} numeric>
                  {stateLine}
                </Text>
              </HStack>
            ) : null}
          </VStack>
        </Pressable>
        <DownloadControl
          state={downloadState}
          fraction={downloadFraction}
          name={name}
          sizeBytes={sizeBytes}
          showDoneMark={showDoneMark}
          onDownload={() => onDownload(surah)}
          onPause={() => onPause(surah)}
        />
      </HStack>
    </ScreenContent>
  );
};

export const SurahListRow = memo(SurahListRowBase);

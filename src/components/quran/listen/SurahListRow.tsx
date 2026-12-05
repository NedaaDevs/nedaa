import { memo, useEffect } from "react";
import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Pause } from "lucide-react-native";

import { DownloadControl } from "@/components/quran/listen/DownloadControl";
import { DownloadStateLine, STATE_ICON } from "@/components/quran/listen/DownloadStateLine";
import { SurahMedallion } from "@/components/quran/listen/SurahMedallion";
import { SurahName } from "@/components/quran/listen/SurahName";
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
  QURAN_LISTEN_ROW_ACTION as ROW_ACTION,
  QURAN_LISTEN_SIZE,
  QURAN_LISTEN_TEST_ID,
  SURAH_DOWNLOAD_STATE,
  type SurahDownloadState,
} from "@/constants/QuranListen";
import { RevelationPlace } from "@/enums/quran";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { formatFileSizeLocale, formatNumberToLocale } from "@/utils/number";
import { formatPlaybackTime } from "@/utils/playbackTime";
import { canStartDownload, downloadStateLine, spokenSize } from "@/utils/quranListen";
import { localizedSurahName } from "@/utils/surahName";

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

/** The icon before the playback line: loading, playing or paused. */
const PlaybackLead = ({ playback }: { playback: RowPlayback }) => {
  if (playback.loading) return <Spinner size="small" color="$accent" />;
  if (playback.playing) return <PlayingBars />;
  return <Icon as={Pause} size={STATE_ICON} color="$fg" />;
};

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
    const transfer = downloadStateLine(t, downloadState, downloadFraction);
    if (transfer) return transfer;
    const done = downloadState === SURAH_DOWNLOAD_STATE.DONE;
    return { line: null, spoken: done ? t("quran.listen.onDevice") : null };
  };
  const { line: stateLine, spoken: spokenState } = rowState();
  const saved = downloadState === SURAH_DOWNLOAD_STATE.DONE;
  const canDownload = canStartDownload(downloadState);

  // "Al-Kahf, surah 18, Meccan, 110 ayahs, 24 megabytes, on this device"
  const label = [
    name,
    t("a11y.quran.listen.surahNumber", { number: formatNumberToLocale(String(surah)) }),
    place,
    ayahs,
    sizeBytes > 0 ? spokenSize(t, sizeBytes) : null,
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
            { name: ROW_ACTION.PLAY, label: t("a11y.quran.listen.play") },
            ...(canDownload
              ? [{ name: ROW_ACTION.DOWNLOAD, label: t("a11y.quran.listen.download") }]
              : []),
            ...(saved
              ? [{ name: ROW_ACTION.DELETE, label: t("a11y.quran.listen.deleteSurah", { name }) }]
              : []),
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            const action = nativeEvent.actionName;
            if (action === ROW_ACTION.ACTIONS) onActions(surah);
            if (action === ROW_ACTION.PLAY) onPress(surah);
            if (action === ROW_ACTION.DOWNLOAD) onDownload(surah);
            if (action === ROW_ACTION.DELETE) onDelete(surah);
          }}>
          <SurahMedallion surah={surah} active={current} />
          <VStack flex={1} minWidth={0}>
            <SurahName name={name} size="lg" />
            {meta ? (
              <Text size="helper" color="$mutedSky" numberOfLines={1}>
                {meta}
              </Text>
            ) : null}
            {stateLine ? (
              <DownloadStateLine
                testID={QURAN_LISTEN_TEST_ID.ROW_STATE}
                state={playback ? null : downloadState}
                line={stateLine}
                lead={playback ? <PlaybackLead playback={playback} /> : undefined}
              />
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

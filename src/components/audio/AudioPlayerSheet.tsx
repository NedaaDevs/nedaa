import { useMemo, useState, type RefObject } from "react";
import { View, type HostInstance } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";
import { Play, SkipBack, SkipForward } from "lucide-react-native";

import {
  AudioStatusLine,
  PlayFace,
  progressFraction,
  useLivePosition,
  usePlayControl,
} from "@/components/audio/AudioPlayerParts";
import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { SurahName } from "@/components/quran/listen/SurahName";
import { Actionsheet, ActionsheetContent, ActionsheetTitle } from "@/components/ui/actionsheet";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { DISABLED_OPACITY } from "@/components/ui/button/intents";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { HStack } from "@/components/ui/hstack";
import { Icon, ICON_SIZES } from "@/components/ui/icon";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import {
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_SIZE,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  type AudioExtra,
  SEEK_STEP_SECONDS,
} from "@/constants/AudioPlayer";
import { useRTL } from "@/contexts/RTLContext";
import {
  type AudioPlayerExtra,
  type AudioPlayerStep,
  type AudioPlayerView,
} from "@/types/audioPlayer";
import { formatPlaybackTime } from "@/utils/playbackTime";

/** A step's control, dimmed and still when there is no step that way. */
const StepControl = ({ step, icon }: { step: AudioPlayerStep; icon: typeof SkipBack }) => (
  <Pressable
    onPress={step.onPress}
    disabled={step.disabled}
    accessibilityRole="button"
    accessibilityLabel={step.label}
    accessibilityState={{ disabled: !!step.disabled }}
    opacity={step.disabled ? DISABLED_OPACITY : 1}
    width={AUDIO_PLAYER_SIZE.STEP}
    height={AUDIO_PLAYER_SIZE.STEP}
    borderRadius="$pill"
    alignItems="center"
    justifyContent="center">
    <Icon as={icon} size="xl" color="$fg" />
  </Pressable>
);

/** A head-row action in words. */
const HeadAction = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Button
    size="md"
    intent="link"
    tone="quiet"
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}>
    <Button.Text>{label}</Button.Text>
  </Button>
);

/** A recitation's time: a seek bar that runs left to right, and its clock. */
const SeekBar = ({ view }: { view: AudioPlayerView }) => {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const playing = view.state === AUDIO_PLAYER_STATE.PLAYING;
  const position = useLivePosition(view.progress, playing);
  const time = view.progress.kind === AUDIO_PROGRESS.TIME ? view.progress : null;
  const duration = time?.duration ?? 0;
  const onSeek = time?.onSeek;
  const ready = view.state !== AUDIO_PLAYER_STATE.LOADING && duration > 0;

  // Built once per track size and length, not on every tick of the clock.
  const pan = useMemo(() => {
    const fractionAt = (x: number) => (width > 0 ? Math.min(1, Math.max(0, x / width)) : 0);
    return Gesture.Pan()
      .runOnJS(true)
      .enabled(ready)
      .minDistance(0)
      .onBegin((e) => setScrub(fractionAt(e.x)))
      .onUpdate((e) => setScrub(fractionAt(e.x)))
      .onEnd((e) => onSeek?.(fractionAt(e.x) * duration))
      .onFinalize(() => setScrub(null));
  }, [ready, width, duration, onSeek]);
  if (!time || !onSeek) return null;
  const fraction = scrub ?? progressFraction(view.progress, position);
  const shown = scrub !== null ? scrub * duration : position;
  const step = Math.min(SEEK_STEP_SECONDS, duration);
  const percent: `${number}%` = `${fraction * 100}%`;

  return (
    <VStack gap="$1.5">
      <GestureDetector gesture={pan}>
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("a11y.quran.listen.seek")}
          accessibilityValue={{ text: formatPlaybackTime(shown) }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          accessibilityState={{ disabled: !ready }}
          // Like the drag, a screen reader's seek waits until the audio loads.
          onAccessibilityAction={(e) => {
            if (!ready) return;
            onSeek(
              Math.min(
                duration,
                Math.max(0, shown + (e.nativeEvent.actionName === "increment" ? step : -step))
              )
            );
          }}
          // Time runs left to right in every language.
          style={{ direction: "ltr", height: AUDIO_PLAYER_SIZE.CONTROL, justifyContent: "center" }}>
          <Box height={AUDIO_PLAYER_SIZE.TRACK} borderRadius="$pill" backgroundColor="$track">
            <View
              testID={AUDIO_PLAYER_PART.SEEK_FILL}
              style={{ width: percent, height: AUDIO_PLAYER_SIZE.TRACK, left: 0 }}>
              <Box flex={1} borderRadius="$pill" backgroundColor="$accent" />
            </View>
            <View
              testID={AUDIO_PLAYER_PART.SEEK_THUMB}
              style={{
                position: "absolute",
                left: percent,
                top: (AUDIO_PLAYER_SIZE.TRACK - AUDIO_PLAYER_SIZE.HANDLE) / 2,
                marginLeft: -AUDIO_PLAYER_SIZE.HANDLE / 2,
                width: AUDIO_PLAYER_SIZE.HANDLE,
                height: AUDIO_PLAYER_SIZE.HANDLE,
              }}>
              <Box flex={1} borderRadius="$pill" backgroundColor="$accent" />
            </View>
          </Box>
        </View>
      </GestureDetector>
      <HStack justifyContent="space-between" style={{ direction: "ltr" }}>
        <Text size="xs" color="$muted">
          {formatPlaybackTime(shown)}
        </Text>
        <Text size="xs" color="$muted">
          {formatPlaybackTime(duration)}
        </Text>
      </HStack>
    </VStack>
  );
};

/** How far a list of items has come, filling from the start edge. */
const ItemsBar = ({ view }: { view: AudioPlayerView }) => {
  if (view.progress.kind !== AUDIO_PROGRESS.ITEMS) return null;
  const fraction = progressFraction(view.progress, 0);
  return (
    <VStack gap="$1.5">
      <Box
        height={AUDIO_PLAYER_SIZE.TRACK}
        borderRadius="$pill"
        backgroundColor="$track"
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={view.progress.caption}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}>
        <Box
          width={`${fraction * 100}%`}
          height={AUDIO_PLAYER_SIZE.TRACK}
          borderRadius="$pill"
          backgroundColor="$accent"
        />
      </Box>
      {/* The bar above says the caption, so a reader skips it here. */}
      <Text
        size="xs"
        color="$muted"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {view.progress.caption}
      </Text>
    </VStack>
  );
};

/** The failure in place of the progress, with Try again; the bar speaks it. */
const FailureSlot = ({ view }: { view: AudioPlayerView }) => {
  const { t } = useTranslation();
  if (!view.error) return null;
  return (
    <VStack gap="$1">
      <Text size="md" fontWeight="600" color="$fg">
        {view.error.title}
      </Text>
      <Text size="sm" color="$muted">
        {view.error.help}
      </Text>
      <TextAction label={t("audioPlayer.tryAgain")} onPress={view.error.onRetry} />
    </VStack>
  );
};

/** One setting under the controls: its name and its value; opens its list. */
const ExtraControl = ({ extra, onOpen }: { extra: AudioPlayerExtra; onOpen: () => void }) => {
  const { t } = useTranslation();
  return (
    <Pressable
      testID={`${AUDIO_PLAYER_PART.EXTRA}-${extra.key}`}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={t("a11y.join", { first: extra.name, second: extra.value })}
      accessibilityHint={t("a11y.audioPlayer.extraHint")}
      flex={1}
      minHeight={AUDIO_PLAYER_SIZE.EXTRA_HEIGHT}
      borderRadius="$control"
      backgroundColor="$surface"
      paddingHorizontal="$3"
      justifyContent="center">
      <Text size="xs" color="$muted" numberOfLines={1}>
        {extra.name}
      </Text>
      <Text size="sm" fontWeight="600" color="$fg" numberOfLines={1}>
        {extra.value}
      </Text>
    </Pressable>
  );
};

/** A setting's options in place of the sheet's content, with Back. */
const ExtraList = ({ extra, onDone }: { extra: AudioPlayerExtra; onDone: () => void }) => {
  const { t } = useTranslation();
  return (
    <VStack gap="$group">
      <HStack alignItems="center" gap="$stack">
        <HeadAction label={t("common.back")} onPress={onDone} />
        <ActionsheetTitle>
          <Text size="lg" fontWeight="600" color="$fg">
            {extra.name}
          </Text>
        </ActionsheetTitle>
      </HStack>
      <ChoiceGroup label={extra.name} variant={LIST_ROW_VARIANT.GROUPED}>
        {extra.options.map((option) => (
          <ChoiceRow
            key={option.key}
            title={option.label}
            selected={option.selected}
            onPress={() => {
              option.onSelect();
              onDone();
            }}
          />
        ))}
      </ChoiceGroup>
    </VStack>
  );
};

type Props = {
  view: AudioPlayerView;
  isOpen: boolean;
  onClose: () => void;
  /** What it says as the state changes, while it covers the bar. */
  voice?: string | null;
  /** Gets reader focus once the sheet closes: the control that opened it. */
  finalFocusRef?: RefObject<HostInstance | null>;
};

/** Every control of the audio that plays, Quran or Athkar. */
export const AudioPlayerSheet = ({ view, isOpen, onClose, voice = null, finalFocusRef }: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const control = usePlayControl(view);
  // On failure Try again sits in the progress slot, so play rests.
  const failed = view.state === AUDIO_PLAYER_STATE.ERROR;
  const play = failed
    ? { label: t("audioPlayer.play"), icon: Play, onPress: view.onPlay, busy: false }
    : control;
  const [listKey, setListKey] = useState<AudioExtra | null>(null);
  const list = view.extras.find((extra) => extra.key === listKey);
  const close = () => {
    setListKey(null);
    onClose();
  };

  return (
    <Actionsheet isOpen={isOpen} onClose={close} fitContent finalFocusRef={finalFocusRef}>
      <ActionsheetContent>
        <SpokenStatus message={voice} testID={AUDIO_PLAYER_PART.VOICE} />
        {list ? (
          <ExtraList extra={list} onDone={() => setListKey(null)} />
        ) : (
          <VStack gap="$group">
            <HStack alignItems="center" justifyContent="space-between">
              <HeadAction label={t("common.close")} onPress={close} />
              <HeadAction label={t("common.stop")} onPress={view.onStop} />
            </HStack>

            <VStack alignItems="center" gap="$2">
              <ReciterMark name={view.reciter} size={AUDIO_PLAYER_SIZE.SHEET_MARK} />
              <ActionsheetTitle>
                {view.titleIsSurah ? (
                  <SurahName name={view.title} size="2xl" />
                ) : (
                  <Text size="2xl" fontWeight="600" color="$fg" numberOfLines={1}>
                    {view.title}
                  </Text>
                )}
              </ActionsheetTitle>
              <Text size="sm" color="$muted" numberOfLines={1}>
                {view.subtitle}
              </Text>
              {/* The failure has its own slot; the audio's line sits in the progress. */}
              {failed ? null : <AudioStatusLine view={view} short />}
            </VStack>

            {failed ? (
              <FailureSlot view={view} />
            ) : view.progress.kind === AUDIO_PROGRESS.TIME ? (
              <SeekBar view={view} />
            ) : (
              <ItemsBar view={view} />
            )}

            <HStack alignItems="center" justifyContent="center" gap="$5">
              {view.previous ? (
                <StepControl step={view.previous} icon={isRTL ? SkipForward : SkipBack} />
              ) : null}
              <Pressable
                testID={AUDIO_PLAYER_PART.PLAY}
                onPress={play.onPress}
                disabled={play.busy || failed}
                accessibilityRole="button"
                accessibilityLabel={play.label}
                accessibilityState={{ disabled: play.busy || failed }}
                opacity={failed ? DISABLED_OPACITY : 1}
                width={AUDIO_PLAYER_SIZE.PLAY}
                height={AUDIO_PLAYER_SIZE.PLAY}
                borderRadius="$pill"
                backgroundColor="$accent"
                alignItems="center"
                justifyContent="center">
                <PlayFace icon={play.icon} busy={play.busy} size={ICON_SIZES["3xl"]} />
              </Pressable>
              {view.next ? (
                <StepControl step={view.next} icon={isRTL ? SkipBack : SkipForward} />
              ) : null}
            </HStack>

            {view.extras.length > 0 ? (
              <HStack gap="$2">
                {view.extras.map((extra) => (
                  <ExtraControl
                    key={extra.key}
                    extra={extra}
                    onOpen={() => setListKey(extra.key)}
                  />
                ))}
              </HStack>
            ) : null}

            {view.onOpenInReader ? (
              <TextAction
                label={t("audioPlayer.openInReader")}
                hint={t("a11y.audioPlayer.openInReaderHint")}
                onPress={() => {
                  close();
                  view.onOpenInReader?.();
                }}
              />
            ) : null}
          </VStack>
        )}
      </ActionsheetContent>
    </Actionsheet>
  );
};

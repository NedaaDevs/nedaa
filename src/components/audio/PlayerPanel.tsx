import { useMemo, useState } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";
import {
  Bookmark,
  Gauge,
  Headphones,
  Play,
  SkipBack,
  SkipForward,
  Ellipsis,
} from "lucide-react-native";

import {
  AudioStatusLine,
  PlayFace,
  progressFraction,
  useLivePosition,
  usePlayControl,
} from "@/components/audio/AudioPlayerParts";
import { TimerControl, TimerLine, TimerPage } from "@/components/audio/PlaybackTimer";
import { RepeatRound } from "@/components/audio/RepeatRound";
import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { SurahName } from "@/components/quran/listen/SurahName";
import { ActionsheetTitle } from "@/components/ui/actionsheet";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { DISABLED_OPACITY } from "@/components/ui/button/intents";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { HStack } from "@/components/ui/hstack";
import { Icon, ICON_SIZES, type IconSize } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { ListRow, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pressable, type PressableProps } from "@/components/ui/pressable";
import { SwitchGroup } from "@/components/ui/switch-group";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import {
  AUDIO_CONTROL,
  AUDIO_PLAYER_CONTROL_SIZE,
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_SIZE,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SHEET_PAGE,
  type AudioControl,
  type AudioExtra,
  type AudioPlayerControlSize,
  type AudioSheetPage,
  SEEK_STEP_SECONDS,
} from "@/constants/AudioPlayer";
import { useRTL } from "@/contexts/RTLContext";
import {
  type AudioPlayerExtra,
  type AudioPlayerOutput,
  type AudioPlayerSave,
  type AudioPlayerSpeed,
  type AudioPlayerStep,
  type AudioPlayerView,
  type AudioPlayerSection,
  type AudioHostPage,
} from "@/types/audioPlayer";
import { formatPlaybackSpeed, playbackSpeedValue, playbackSpeedWord } from "@/utils/playbackSpeed";
import { formatPlaybackTime } from "@/utils/playbackTime";

/** A step's control, dimmed and still when there is no step that way. */
const StepControl = ({
  step,
  icon,
  size,
  iconSize,
}: {
  step: AudioPlayerStep;
  icon: typeof SkipBack;
  size: PressableProps["width"];
  iconSize: IconSize;
}) => (
  <Pressable
    onPress={step.onPress}
    disabled={step.disabled}
    accessibilityRole="button"
    accessibilityLabel={step.label}
    accessibilityState={{ disabled: !!step.disabled }}
    opacity={step.disabled ? DISABLED_OPACITY : 1}
    width={size}
    height={size}
    borderRadius="$pill"
    alignItems="center"
    justifyContent="center">
    <Icon as={icon} size={iconSize} color="$fg" />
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

/** The control that opens the listening options: an icon, named for the ear. */
const OptionsControl = ({ onOpen }: { onOpen: () => void }) => {
  const { t } = useTranslation();
  return (
    <Pressable
      testID={AUDIO_PLAYER_PART.OPTIONS}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={t("audioPlayer.options.title")}
      accessibilityHint={t("a11y.audioPlayer.optionsHint")}
      width={AUDIO_PLAYER_SIZE.OPTIONS}
      minHeight={AUDIO_PLAYER_SIZE.EXTRA_HEIGHT}
      borderRadius="$control"
      backgroundColor="$surface"
      alignItems="center"
      justifyContent="center">
      <Icon as={Ellipsis} size="xl" color="$fg" />
    </Pressable>
  );
};

/** A page of the sheet: the way back, and its title. */
const PageHead = ({ back, title, onBack }: { back: string; title: string; onBack: () => void }) => (
  <VStack gap="$1" alignItems="flex-start">
    <HeadAction label={back} onPress={onBack} />
    <ActionsheetTitle>
      <Text size="lg" fontWeight="600" color="$fg">
        {title}
      </Text>
    </ActionsheetTitle>
  </VStack>
);

/** Where the sound plays: a button to the system's picker, or the fact. */
const OutputRow = ({ output }: { output: AudioPlayerOutput }) => {
  const { t } = useTranslation();
  const title = t("audioPlayer.output.title");
  return output.onPick ? (
    <ListRow
      variant={LIST_ROW_VARIANT.GROUPED}
      icon={Headphones}
      title={title}
      value={output.name}
      hint={t("a11y.audioPlayer.outputHint")}
      onPress={output.onPick}
    />
  ) : (
    <ListRow
      variant={LIST_ROW_VARIANT.GROUPED}
      icon={Headphones}
      title={title}
      status={output.name}
      item
    />
  );
};

/** Keeps the audio for later, in a group of its own under the settings. */
const SaveRow = ({ save }: { save: AudioPlayerSave }) => {
  const { t } = useTranslation();
  return (
    <ListGroup>
      <SwitchGroup
        variant={LIST_ROW_VARIANT.GROUPED}
        icon={Bookmark}
        label={t("audioPlayer.saveForLater")}
        value={save.saved}
        onValueChange={save.onToggle}
      />
    </ListGroup>
  );
};

/** The options the audio offers: its speed, where it plays, and Save. */
const OptionsList = ({
  view,
  onSpeed,
  onDone,
}: {
  view: AudioPlayerView;
  onSpeed: () => void;
  onDone: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <VStack gap="$group">
      <PageHead back={t("common.back")} title={t("audioPlayer.options.title")} onBack={onDone} />
      <ListGroup>
        {view.speed ? (
          <ListRow
            key="speed"
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={Gauge}
            title={t("audioPlayer.speed.title")}
            value={playbackSpeedValue(view.speed.rate, t)}
            hint={t("a11y.audioPlayer.extraHint")}
            onPress={onSpeed}
          />
        ) : null}
        {view.output ? <OutputRow key="output" output={view.output} /> : null}
      </ListGroup>
      {view.save ? <SaveRow save={view.save} /> : null}
    </VStack>
  );
};

/** The speeds as one choice; the voice keeps its pitch at each. */
const SpeedList = ({ speed, onDone }: { speed: AudioPlayerSpeed; onDone: () => void }) => {
  const { t } = useTranslation();
  const title = t("audioPlayer.speed.title");
  return (
    <VStack gap="$group">
      <PageHead back={t("audioPlayer.options.title")} title={title} onBack={onDone} />
      <VStack gap="$2">
        <ChoiceGroup label={title} variant={LIST_ROW_VARIANT.GROUPED}>
          {speed.rates.map((rate) => {
            return (
              <ChoiceRow
                key={rate}
                title={formatPlaybackSpeed(rate, t)}
                subtitle={playbackSpeedWord(rate, t)}
                selected={rate === speed.rate}
                onPress={() => {
                  speed.onSelect(rate);
                  onDone();
                }}
              />
            );
          })}
        </ChoiceGroup>
        <Text size="sm" color="$muted">
          {t("audioPlayer.speed.pitch")}
        </Text>
      </VStack>
    </VStack>
  );
};

/**
 * What the full player shows in place of its controls. Its owner keeps it, so
 * the player's move between the sheet and a pane keeps the page.
 */
export type PlayerPage = {
  page: AudioExtra | AudioSheetPage | null;
  hosted: AudioHostPage | null;
  show: (page: AudioExtra | AudioSheetPage) => void;
  host: (page: AudioHostPage) => void;
  toPlayer: () => void;
};

/** One player's page: a setting's list, an options page, or a host's page. */
export const usePlayerPage = (): PlayerPage => {
  const [page, setPage] = useState<AudioExtra | AudioSheetPage | null>(null);
  const [hosted, setHosted] = useState<AudioHostPage | null>(null);
  return {
    page,
    hosted,
    show: setPage,
    host: setHosted,
    toPlayer: () => {
      setPage(null);
      setHosted(null);
    },
  };
};

export type PlayerPanelProps = {
  view: AudioPlayerView;
  /** The page it shows, from its owner. */
  at: PlayerPage;
  /** False while it cannot be seen or reached: a running timer then stays quiet. */
  active: boolean;
  /** Offers Close where the panel can be dismissed, as the sheet can. */
  onClose?: () => void;
  /** What it says as the state changes, while it is the player a reader reaches. */
  voice?: string | null;
  /** Controls left out. A running timer and a changed speed still show. */
  hides?: readonly AudioControl[];
  controlSize?: AudioPlayerControlSize;
  /** A host's own rows, last on the player page. */
  section?: AudioPlayerSection;
};

const NO_HIDES: readonly AudioControl[] = [];

/** The full player for both the sheet and a pane. */
export const PlayerPanel = ({
  view: given,
  at,
  active,
  onClose,
  voice = null,
  hides = NO_HIDES,
  controlSize = AUDIO_PLAYER_CONTROL_SIZE.STANDARD,
  section,
}: PlayerPanelProps) => {
  // A hidden Speed comes back while the audio plays at another speed.
  const keepsSpeed =
    !hides.includes(AUDIO_CONTROL.SET_SPEED) || given.speed?.rate !== AUDIO_NORMAL_RATE;
  const view = keepsSpeed ? given : { ...given, speed: undefined };
  const setsTimer = !hides.includes(AUDIO_CONTROL.SET_TIMER);
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const large = controlSize === AUDIO_PLAYER_CONTROL_SIZE.LARGE;
  const stepSize = large ? AUDIO_PLAYER_SIZE.STEP_LARGE : AUDIO_PLAYER_SIZE.STEP;
  const stepIconSize = large ? "2xl" : "xl";
  const playSize = large ? AUDIO_PLAYER_SIZE.PLAY_LARGE : AUDIO_PLAYER_SIZE.PLAY;
  const playIconSize = large ? AUDIO_PLAYER_SIZE.PLAY_ICON_LARGE : ICON_SIZES["3xl"];
  const control = usePlayControl(view);
  // On failure Try again sits in the progress slot, so play rests.
  const failed = view.state === AUDIO_PLAYER_STATE.ERROR;
  const play = failed
    ? { label: t("audioPlayer.play"), icon: Play, onPress: view.onPlay, busy: false }
    : control;
  const { page, hosted, show, toPlayer } = at;
  const list = view.extras.find((extra) => extra.key === page);
  const hasOptions = !!view.speed || !!view.output || !!view.save;
  // A failed audio cannot play, so it offers no timer.
  const timer = failed ? undefined : view.timer;
  const close = () => {
    toPlayer();
    onClose?.();
  };
  const host = { open: at.host, back: toPlayer };
  const toOptions = () => show(AUDIO_SHEET_PAGE.OPTIONS);

  return (
    <>
      <SpokenStatus message={voice} testID={AUDIO_PLAYER_PART.VOICE} />
      {hosted ? (
        <VStack gap="$group">
          <PageHead back={t("common.back")} title={hosted.title} onBack={toPlayer} />
          {hosted.body}
        </VStack>
      ) : list ? (
        <ExtraList extra={list} onDone={toPlayer} />
      ) : page === AUDIO_SHEET_PAGE.TIMER && timer && setsTimer ? (
        <TimerPage
          item={timer}
          onDone={toPlayer}
          head={
            <PageHead
              back={t("common.back")}
              title={t("quran.listen.timer.name")}
              onBack={toPlayer}
            />
          }
        />
      ) : page === AUDIO_SHEET_PAGE.SPEED && view.speed ? (
        <SpeedList speed={view.speed} onDone={toOptions} />
      ) : page === AUDIO_SHEET_PAGE.OPTIONS && hasOptions ? (
        <OptionsList view={view} onSpeed={() => show(AUDIO_SHEET_PAGE.SPEED)} onDone={toPlayer} />
      ) : (
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent={onClose ? "space-between" : "flex-end"}>
            {onClose ? <HeadAction label={t("common.close")} onPress={close} /> : null}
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
            {view.repeat && !failed ? <RepeatRound repeat={view.repeat} /> : null}
          </VStack>

          {failed ? (
            <FailureSlot view={view} />
          ) : view.progress.kind === AUDIO_PROGRESS.TIME ? (
            <SeekBar view={view} />
          ) : (
            <ItemsBar view={view} />
          )}
          {timer ? <TimerLine item={timer} quiet={!active} /> : null}

          <HStack alignItems="center" justifyContent="center" gap="$5">
            {view.previous ? (
              <StepControl
                step={view.previous}
                icon={isRTL ? SkipForward : SkipBack}
                size={stepSize}
                iconSize={stepIconSize}
              />
            ) : null}
            <Pressable
              testID={AUDIO_PLAYER_PART.PLAY}
              onPress={play.onPress}
              disabled={play.busy || failed}
              accessibilityRole="button"
              accessibilityLabel={play.label}
              accessibilityState={{ disabled: play.busy || failed }}
              opacity={failed ? DISABLED_OPACITY : 1}
              width={playSize}
              height={playSize}
              borderRadius="$pill"
              backgroundColor="$accent"
              alignItems="center"
              justifyContent="center">
              <PlayFace icon={play.icon} busy={play.busy} size={playIconSize} />
            </Pressable>
            {view.next ? (
              <StepControl
                step={view.next}
                icon={isRTL ? SkipBack : SkipForward}
                size={stepSize}
                iconSize={stepIconSize}
              />
            ) : null}
          </HStack>

          {view.extras.length > 0 || (timer && setsTimer) || hasOptions ? (
            // With controls hidden, the lone options control sits under play.
            <HStack gap="$2" justifyContent={hides.length > 0 ? "center" : undefined}>
              {view.extras.map((extra) => (
                <ExtraControl key={extra.key} extra={extra} onOpen={() => show(extra.key)} />
              ))}
              {timer && setsTimer ? (
                <TimerControl item={timer} onOpen={() => show(AUDIO_SHEET_PAGE.TIMER)} />
              ) : null}
              {hasOptions ? <OptionsControl onOpen={toOptions} /> : null}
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
          {typeof section === "function" ? section(host) : section}
        </VStack>
      )}
    </>
  );
};

import type { RefObject } from "react";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react-native";

import {
  AudioStatusLine,
  PlayFace,
  audioStateText,
  audioStatusText,
  progressFraction,
  useLivePosition,
  usePlayControl,
} from "@/components/audio/AudioPlayerParts";
import { TimerLine } from "@/components/audio/PlaybackTimer";
import { ProgressLine } from "@/components/audio/ProgressLine";
import { RepeatRound, repeatRoundText } from "@/components/audio/RepeatRound";
import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { HStack } from "@/components/ui/hstack";
import { Icon, ICON_SIZES } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { Material, MATERIAL, useMaterialSurface } from "@/components/ui/material";
import { MATERIAL_SURFACE } from "@/components/ui/material/surface";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  AUDIO_PLAYER_CONTROL_SIZE,
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_SIZE,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
  type AudioPlayerControlSize,
} from "@/constants/AudioPlayer";
import { type AudioPlayerView } from "@/types/audioPlayer";

type Props = {
  view: AudioPlayerView;
  /** Opens the sheet with every control. */
  onOpen: () => void;
  /** The control that opens the sheet, for focus to return to. */
  openerRef?: RefObject<HostInstance | null>;
  /** What it says as the state changes; its own state when not given. */
  voice?: string | null;
  /** Keeps the timer's line silent, while the sheet speaks for it. */
  quietTimer?: boolean;
  /** A row of a card around it: no card, edge or material of its own. */
  flush?: boolean;
  controlSize?: AudioPlayerControlSize;
};

/** What plays, with play or pause and stop; its body opens the sheet. */
export const AudioPlayerBar = ({
  view,
  onOpen,
  openerRef,
  voice,
  quietTimer,
  flush,
  controlSize = AUDIO_PLAYER_CONTROL_SIZE.STANDARD,
}: Props) => {
  const { t } = useTranslation();
  const large = controlSize === AUDIO_PLAYER_CONTROL_SIZE.LARGE;
  const buttonSize = large ? AUDIO_PLAYER_SIZE.CONTROL_LARGE : AUDIO_PLAYER_SIZE.CONTROL;
  const iconSize = large ? "lg" : "md";
  const play = usePlayControl(view);
  const position = useLivePosition(view.progress, view.state === AUDIO_PLAYER_STATE.PLAYING);
  const fraction = progressFraction(view.progress, position);
  const surface = useMaterialSurface(MATERIAL.BAR) === MATERIAL_SURFACE.GLASS;
  // Flush in a card, it draws as glass does: the card around it is the surface.
  const glass = surface || !!flush;
  const edge = glass ? 0 : AUDIO_PLAYER_SIZE.BAR_EDGE;

  const shell = {
    testID: AUDIO_PLAYER_PART.BAR,
    accessibilityRole: "toolbar",
    accessibilityLabel: t("audioPlayer.group"),
  } as const;
  const card = (
    // Clips the progress line to the corners; on glass the lift stays outside.
    <VStack
      testID={AUDIO_PLAYER_PART.BAR_CARD}
      {...(glass ? undefined : shell)}
      minHeight={AUDIO_PLAYER_SIZE.BAR_HEIGHT}
      borderRadius="$card"
      borderWidth={edge}
      borderColor={glass ? undefined : "$outline"}
      backgroundColor={glass ? undefined : "$raised"}
      overflow="hidden"
      justifyContent="center">
      <HStack
        minHeight={AUDIO_PLAYER_SIZE.BAR_HEIGHT - 2 * edge}
        alignItems="center"
        gap="$2"
        paddingStart="$3"
        paddingEnd="$1.5">
        <Pressable
          ref={openerRef}
          testID={AUDIO_PLAYER_PART.BAR_BODY}
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={[view.title, audioStatusText(view, t)]
            .concat(view.repeat ? repeatRoundText(view.repeat, t) : [])
            .reduce((first, second) => t("a11y.join", { first, second }))}
          accessibilityHint={t("a11y.audioPlayer.openHint")}
          // A list's place is in the label's line; time gets a value.
          accessibilityValue={
            view.progress.kind === AUDIO_PROGRESS.TIME
              ? { min: 0, max: 100, now: Math.round(fraction * 100) }
              : undefined
          }
          flex={1}
          minHeight={AUDIO_PLAYER_SIZE.CONTROL}
          flexDirection="row"
          alignItems="center"
          gap="$3">
          <ReciterMark name={view.reciter} size={AUDIO_PLAYER_SIZE.BAR_MARK} />
          <VStack flex={1}>
            <Text size="md" fontWeight="600" color="$fg" numberOfLines={1}>
              {view.title}
            </Text>
            {/* The round rides the status line, so the title keeps the width. */}
            <HStack alignItems="center" gap="$2">
              <VStack flex={1}>
                <AudioStatusLine view={view} />
              </VStack>
              {view.repeat ? <RepeatRound repeat={view.repeat} /> : null}
            </HStack>
          </VStack>
        </Pressable>
        <Pressable
          testID={AUDIO_PLAYER_PART.PLAY}
          onPress={play.onPress}
          disabled={play.busy}
          accessibilityRole="button"
          accessibilityLabel={play.label}
          accessibilityState={{ disabled: play.busy }}
          width={buttonSize}
          height={buttonSize}
          borderRadius="$pill"
          backgroundColor="$accent"
          alignItems="center"
          justifyContent="center">
          <PlayFace icon={play.icon} busy={play.busy} size={ICON_SIZES[iconSize]} />
        </Pressable>
        <Pressable
          onPress={view.onStop}
          accessibilityRole="button"
          accessibilityLabel={t("common.stop")}
          width={buttonSize}
          height={buttonSize}
          alignItems="center"
          justifyContent="center">
          <Icon as={X} size={iconSize} color="$muted" />
        </Pressable>
      </HStack>
      {/* The timer's line sits under the body, with its own cancel. */}
      {view.timer && view.state !== AUDIO_PLAYER_STATE.ERROR ? (
        <VStack paddingHorizontal="$2" paddingBottom="$2">
          <TimerLine item={view.timer} quiet={quietTimer} />
        </VStack>
      ) : null}
      {/* Recited time runs left to right; a list of items, from the start. */}
      <ProgressLine fraction={fraction} ltr={view.source === AUDIO_SOURCE.QURAN} />
      {/* The player's one voice: each change of state, said once. */}
      <SpokenStatus
        message={voice === undefined ? audioStateText(view, t) : voice}
        testID={AUDIO_PLAYER_PART.VOICE}
      />
    </VStack>
  );

  // On glass it shares the tab bar's material; elsewhere it is an opaque card.
  if (flush) {
    return <VStack {...shell}>{card}</VStack>;
  }
  return glass ? (
    <Material {...shell} material={MATERIAL.BAR} radius="$card" ring>
      {card}
    </Material>
  ) : (
    card
  );
};

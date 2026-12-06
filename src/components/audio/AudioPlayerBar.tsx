import type { RefObject } from "react";
import { View, type HostInstance } from "react-native";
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
import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon, ICON_SIZES } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_SIZE,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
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
};

/** What plays, with play or pause and stop; its body opens the sheet. */
export const AudioPlayerBar = ({ view, onOpen, openerRef, voice }: Props) => {
  const { t } = useTranslation();
  const play = usePlayControl(view);
  const position = useLivePosition(view.progress, view.state === AUDIO_PLAYER_STATE.PLAYING);
  const fraction = progressFraction(view.progress, position);

  return (
    <VStack
      testID={AUDIO_PLAYER_PART.BAR}
      accessibilityRole="toolbar"
      accessibilityLabel={t("audioPlayer.group")}
      height={AUDIO_PLAYER_SIZE.BAR_HEIGHT}
      borderRadius="$card"
      borderWidth={AUDIO_PLAYER_SIZE.BAR_EDGE}
      borderColor="$outline"
      backgroundColor="$raised"
      overflow="hidden"
      justifyContent="center">
      <HStack alignItems="center" gap="$2" paddingStart="$3" paddingEnd="$1.5">
        <Pressable
          ref={openerRef}
          testID={AUDIO_PLAYER_PART.BAR_BODY}
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={t("a11y.join", {
            first: view.title,
            second: audioStatusText(view, t),
          })}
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
            <AudioStatusLine view={view} />
          </VStack>
        </Pressable>
        <Pressable
          testID={AUDIO_PLAYER_PART.PLAY}
          onPress={play.onPress}
          disabled={play.busy}
          accessibilityRole="button"
          accessibilityLabel={play.label}
          accessibilityState={{ disabled: play.busy }}
          width={AUDIO_PLAYER_SIZE.CONTROL}
          height={AUDIO_PLAYER_SIZE.CONTROL}
          borderRadius="$pill"
          backgroundColor="$accent"
          alignItems="center"
          justifyContent="center">
          <PlayFace icon={play.icon} busy={play.busy} size={ICON_SIZES.md} />
        </Pressable>
        <Pressable
          onPress={view.onStop}
          accessibilityRole="button"
          accessibilityLabel={t("common.stop")}
          width={AUDIO_PLAYER_SIZE.CONTROL}
          height={AUDIO_PLAYER_SIZE.CONTROL}
          alignItems="center"
          justifyContent="center">
          <Icon as={X} size="md" color="$muted" />
        </Pressable>
      </HStack>
      <Box
        position="absolute"
        start={0}
        end={0}
        bottom={0}
        height={AUDIO_PLAYER_SIZE.BAR_LINE}
        backgroundColor="$track"
        // Recited time runs left to right; a list of items, from the start.
        style={view.source === AUDIO_SOURCE.QURAN ? { direction: "ltr" } : undefined}>
        <View style={{ width: `${fraction * 100}%`, height: "100%" }}>
          <Box flex={1} backgroundColor="$accent" />
        </View>
      </Box>
      {/* The player's one voice: each change of state, said once. */}
      <SpokenStatus
        message={voice === undefined ? audioStateText(view, t) : voice}
        testID={AUDIO_PLAYER_PART.VOICE}
      />
    </VStack>
  );
};

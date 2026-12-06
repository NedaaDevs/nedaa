import { useEffect, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pause, Play, RotateCw } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { AUDIO_PLAYER_STATE, AUDIO_PROGRESS, SECOND_MS } from "@/constants/AudioPlayer";
import { type AudioPlayerProgress, type AudioPlayerView } from "@/types/audioPlayer";
import { isolateName } from "@/utils/digits";

/** The loading mark's edge against its size. */
const RING_EDGE = 2;

/** What to say: a failure, a note, the state, or where it plays; else null. */
export const audioStateText = (view: AudioPlayerView, t: TFunction): string | null => {
  if (view.note && view.state !== AUDIO_PLAYER_STATE.ERROR) return view.note;
  switch (view.state) {
    case AUDIO_PLAYER_STATE.LOADING:
      return view.between ? null : t("audioPlayer.preparing");
    case AUDIO_PLAYER_STATE.ERROR:
      return t("audioPlayer.couldNotPlay");
    case AUDIO_PLAYER_STATE.PAUSED:
      return t("audioPlayer.pausedOnly");
    default:
      // Sound on another screen, such as a TV, is easy to miss on the phone.
      return view.output?.elsewhere
        ? t("audioPlayer.output.playingOn", { name: isolateName(view.output.name) })
        : null;
  }
};

/** The bar's line: the state, with the audio's own line while it has one. */
export const audioStatusText = (view: AudioPlayerView, t: TFunction): string => {
  if (!view.note && view.state === AUDIO_PLAYER_STATE.PAUSED && view.line)
    return t("audioPlayer.paused", { line: view.line });
  return audioStateText(view, t) ?? view.line;
};

/**
 * The status line the bar and the sheet both write; `short` leaves out the
 * audio's own line, which the sheet shows elsewhere. The bar speaks it.
 */
export const AudioStatusLine = ({ view, short }: { view: AudioPlayerView; short?: boolean }) => {
  const { t } = useTranslation();
  const text = short ? audioStateText(view, t) : audioStatusText(view, t);
  if (!text) return null;
  return (
    <Text
      size="sm"
      color={view.state === AUDIO_PLAYER_STATE.ERROR ? "$danger" : "$muted"}
      numberOfLines={1}>
      {text}
    </Text>
  );
};

/** Seconds played, moved on at the audio's speed between the player's ticks
 *  so the bar and the clock move smoothly while the audio plays. */
export const useLivePosition = (progress: AudioPlayerProgress, playing: boolean): number => {
  const [now, setNow] = useState(0);
  const ticking = playing && progress.kind === AUDIO_PROGRESS.TIME;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), SECOND_MS);
    return () => clearInterval(id);
  }, [ticking]);
  if (progress.kind !== AUDIO_PROGRESS.TIME) return 0;
  const { position, duration, updatedAt, rate } = progress;
  const ahead =
    playing && updatedAt > 0 && now > 0 ? Math.max(0, ((now - updatedAt) * rate) / SECOND_MS) : 0;
  return duration > 0 ? Math.min(duration, position + ahead) : position;
};

/** How far the audio has come, from 0 to 1. */
export const progressFraction = (progress: AudioPlayerProgress, position: number): number => {
  if (progress.kind === AUDIO_PROGRESS.ITEMS) return Math.min(1, Math.max(0, progress.fraction));
  return progress.duration > 0 ? Math.min(1, Math.max(0, position / progress.duration)) : 0;
};

/** The play control's job in each state, and its words. */
export const usePlayControl = (view: AudioPlayerView) => {
  const { t } = useTranslation();
  switch (view.state) {
    case AUDIO_PLAYER_STATE.PLAYING:
      return { label: t("audioPlayer.pause"), icon: Pause, onPress: view.onPause, busy: false };
    case AUDIO_PLAYER_STATE.ERROR:
      return {
        label: t("audioPlayer.tryAgain"),
        icon: RotateCw,
        onPress: view.error.onRetry,
        busy: false,
      };
    case AUDIO_PLAYER_STATE.LOADING:
      return {
        label: t(view.between ? "audioPlayer.play" : "audioPlayer.preparing"),
        icon: Play,
        onPress: view.onPlay,
        busy: true,
      };
    default:
      return { label: t("audioPlayer.play"), icon: Play, onPress: view.onPlay, busy: false };
  }
};

/** The play control's face: a still dashed ring while the audio is prepared. */
export const PlayFace = ({
  icon,
  busy,
  size,
}: {
  icon: typeof Play;
  busy: boolean;
  size: number;
}) =>
  busy ? (
    <Box
      width={size}
      height={size}
      borderRadius="$pill"
      borderWidth={RING_EDGE}
      borderStyle="dashed"
      borderColor="$bg"
    />
  ) : (
    <Icon as={icon} size={size} color="$bg" />
  );

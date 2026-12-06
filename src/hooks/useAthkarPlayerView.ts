import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";

import { ATHKAR_GROUP_ORDER, ATHKAR_TYPE, type AthkarGroupOrder } from "@/constants/Athkar";
import { PLAYBACK_RATE_OPTIONS } from "@/constants/AthkarAudio";
import {
  AUDIO_EXTRA,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
} from "@/constants/AudioPlayer";
import { athkarPlayer } from "@/services/athkar-player";
import { reciterRegistry } from "@/services/athkar-reciter-registry";
import { useAthkarStore } from "@/stores/athkar";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import type { AthkarState } from "@/types/athkar";
import { PLAYER_STATE, type PlayerState } from "@/types/athkar-audio";
import { type AudioPlayerState, type AudioPlayerView } from "@/types/audioPlayer";
import { formatNumberToLocale } from "@/utils/number";

/** How a group's turn reads: a round, or a repeat of the one text. */
const GROUP_TURN = {
  [ATHKAR_GROUP_ORDER.BY_ROUND]: "athkar.focus.round",
  [ATHKAR_GROUP_ORDER.EACH_IN_FULL]: "athkar.audio.repeatCount",
} as const satisfies Record<AthkarGroupOrder, ParseKeys>;

/** Session states the player shows; the rest have nothing to show. */
const STATE_OF: Partial<
  Record<PlayerState, Exclude<AudioPlayerState, typeof AUDIO_PLAYER_STATE.ERROR>>
> = {
  [PLAYER_STATE.PLAYING]: AUDIO_PLAYER_STATE.PLAYING,
  [PLAYER_STATE.PAUSED]: AUDIO_PLAYER_STATE.PAUSED,
  [PLAYER_STATE.LOADING]: AUDIO_PLAYER_STATE.LOADING,
};

/** The set's name. */
const TITLE = {
  [ATHKAR_TYPE.MORNING]: "athkar.morning",
  [ATHKAR_TYPE.EVENING]: "athkar.evening",
} as const satisfies Record<AthkarState["currentType"], ParseKeys>;

type PlaybackRate = (typeof PLAYBACK_RATE_OPTIONS)[number];

/** The word for each speed. */
const RATE_WORD = {
  0.5: "audioPlayer.speed.rate.0_5",
  0.75: "audioPlayer.speed.rate.0_75",
  1: "audioPlayer.speed.rate.1",
  1.25: "audioPlayer.speed.rate.1_25",
  1.5: "audioPlayer.speed.rate.1_5",
  1.75: "audioPlayer.speed.rate.1_75",
  2: "audioPlayer.speed.rate.2",
} as const satisfies Record<PlaybackRate, ParseKeys>;

const isRate = (rate: number): rate is PlaybackRate =>
  PLAYBACK_RATE_OPTIONS.some((option) => option === rate);

/** The Athkar session's slots, or null while no session plays. */
export const useAthkarPlayerView = (): AudioPlayerView | null => {
  const { t, i18n } = useTranslation();
  const playerState = useAthkarStore((s) => s.playerState);
  const smartPausing = useAthkarStore((s) => s.smartPausing);
  const currentType = useAthkarStore((s) => s.currentType);
  const sessionProgress = useAthkarStore((s) => s.sessionProgress);
  const repeatProgress = useAthkarStore((s) => s.repeatProgress);
  const groupProgress = useAthkarStore((s) => s.groupProgress);
  const groupOrder = useAthkarStore((s) => s.settings.groupOrder);
  const playbackRate = useAthkarAudioStore((s) => s.playbackRate);
  const reciterId = useAthkarAudioStore((s) => s.selectedReciterId);

  const state = STATE_OF[playerState];
  if (!state) return null;

  const n = (value: number) => formatNumberToLocale(String(value));
  const reciterName = reciterRegistry
    .getCachedCatalog()
    ?.reciters.find((reciter) => reciter.id === reciterId)?.name;
  const reciter = reciterName ? reciterRegistry.getLocalizedName(reciterName, i18n.language) : "";

  const dhikr = t("athkar.audio.thikrProgress", {
    current: n(sessionProgress.current),
    total: n(sessionProgress.total),
  });
  const turn = groupProgress
    ? t(GROUP_TURN[groupOrder], {
        current: n(groupProgress.round),
        total: n(groupProgress.totalRounds),
      })
    : t("athkar.audio.repeatCount", {
        current: n(repeatProgress.current),
        total: n(repeatProgress.total),
      });

  const rateLabel = (rate: number) =>
    isRate(rate) ? `${n(rate)}× · ${t(RATE_WORD[rate])}` : `${n(rate)}×`;
  const title = t(TITLE[currentType]);
  const line = `${dhikr} · ${turn}`;

  return {
    source: AUDIO_SOURCE.ATHKAR,
    state,
    between: smartPausing,
    title,
    named: title,
    titleIsSurah: false,
    reciter,
    subtitle: reciter,
    line,
    progress: {
      kind: AUDIO_PROGRESS.ITEMS,
      fraction: sessionProgress.total > 0 ? sessionProgress.current / sessionProgress.total : 0,
      caption: line,
    },
    onPlay: () => void athkarPlayer.play(),
    onPause: () => void athkarPlayer.pause(),
    onStop: () => void athkarPlayer.stop(),
    previous: { label: t("athkar.audio.previous"), onPress: () => void athkarPlayer.previous() },
    next: { label: t("athkar.audio.next"), onPress: () => void athkarPlayer.next() },
    extras: [
      {
        key: AUDIO_EXTRA.SPEED,
        name: t("audioPlayer.speed.title"),
        value: rateLabel(playbackRate),
        options: PLAYBACK_RATE_OPTIONS.map((rate) => ({
          key: String(rate),
          label: rateLabel(rate),
          selected: rate === playbackRate,
          onSelect: () => void athkarPlayer.setPlaybackRate(rate),
        })),
      },
    ],
  };
};

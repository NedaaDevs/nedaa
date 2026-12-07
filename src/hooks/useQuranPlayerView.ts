import { useEffect, useState } from "react";
import { router } from "expo-router";
import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";

import {
  AUDIO_EXTRA,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
  MINUTE_MS,
  SECOND_MS,
  TIMER_CHOICE,
  TIMER_MINUTES,
} from "@/constants/AudioPlayer";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { useIsOffline } from "@/hooks/useIsOffline";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import { isSaved, useListenSavedStore } from "@/stores/quranListenSaved";
import {
  type AudioPlayerExtra,
  type AudioPlayerState,
  type AudioPlayerView,
} from "@/types/audioPlayer";
import {
  QURAN_PLAYBACK_RATES,
  QURAN_PLAY_ERROR,
  SURAH_STEP,
  type SurahStep,
} from "@/constants/QuranListen";
import {
  QURAN_LISTEN_MODE,
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type QuranListenMode,
  type QuranPlayerState,
  type QuranRecitation,
} from "@/types/quran-audio";
import { openQuranReminderTarget } from "@/utils/notificationDeepLink";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

const STATE_OF = {
  [QURAN_PLAYER_STATE.IDLE]: AUDIO_PLAYER_STATE.PAUSED,
  [QURAN_PLAYER_STATE.LOADING]: AUDIO_PLAYER_STATE.LOADING,
  [QURAN_PLAYER_STATE.PLAYING]: AUDIO_PLAYER_STATE.PLAYING,
  [QURAN_PLAYER_STATE.PAUSED]: AUDIO_PLAYER_STATE.PAUSED,
} as const satisfies Record<QuranPlayerState, AudioPlayerState>;

/** What happens when a surah ends, in the order the list shows. */
const AFTER_SURAH = [
  [QURAN_LISTEN_MODE.STOP, "audioPlayer.afterSurah.stop"],
  [QURAN_LISTEN_MODE.ADVANCE, "audioPlayer.afterSurah.advance"],
  [QURAN_LISTEN_MODE.REPEAT_SURAH, "audioPlayer.afterSurah.repeat"],
] as const satisfies readonly (readonly [QuranListenMode, ParseKeys])[];

const minutesUntil = (endsAt: number) => Math.max(0, Math.ceil((endsAt - Date.now()) / MINUTE_MS));

/** Minutes left on a running timer, read once a second. */
const useMinutesLeft = (endsAt: number | null) => {
  // Each reading keeps the timer it was read for, so a new timer never shows
  // the old one's minutes.
  const [read, setRead] = useState<{ endsAt: number; left: number } | null>(null);
  useEffect(() => {
    if (endsAt === null) return;
    const id = setInterval(() => setRead({ endsAt, left: minutesUntil(endsAt) }), SECOND_MS);
    return () => clearInterval(id);
  }, [endsAt]);
  if (endsAt === null) return null;
  return read?.endsAt === endsAt ? read.left : minutesUntil(endsAt);
};

/** The reciter of a recitation, named in the app's language. */
const useReciterName = (recitationId: string | null) => {
  const { i18n } = useTranslation();
  const language = i18n.language;
  // Each name keeps the recitation and language it was read for, so a new
  // recitation never shows the old reciter's name.
  const [read, setRead] = useState<{ id: string; language: string; name: string } | null>(null);
  useEffect(() => {
    if (!recitationId) return;
    let alive = true;
    void quranReciterRegistry.reciterOf(recitationId).then((reciter) => {
      if (!alive) return;
      const name = reciter ? quranReciterRegistry.localizedName(reciter, language) : "";
      setRead({ id: recitationId, language, name });
    });
    return () => {
      alive = false;
    };
  }, [recitationId, language]);
  return read?.id === recitationId && read.language === language ? read.name : "";
};

/** The voice the chosen recitation plays in; null until it resolves. */
const useListenVoice = (recitationId: string) => {
  // Each voice keeps the choice it was read for, so a new choice never steps
  // by the old voice's saved surahs.
  const [read, setRead] = useState<{ id: string; voice: QuranRecitation | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void quranReciterRegistry.resolveListenRecitation(recitationId).then((voice) => {
      if (alive) setRead({ id: recitationId, voice });
    });
    return () => {
      alive = false;
    };
  }, [recitationId]);
  return read?.id === recitationId ? read.voice : null;
};

/** The Quran player's slots, or null while nothing plays or failed. */
export const useQuranPlayerView = (): AudioPlayerView | null => {
  const { t } = useTranslation();
  const offline = useIsOffline();
  const playerState = useQuranAudioStore((s) => s.playerState);
  const currentSurah = useQuranAudioStore((s) => s.currentSurah);
  const queue = useQuranAudioStore((s) => s.queue);
  const listenRecitationId = useQuranAudioStore((s) => s.listenRecitationId);
  const listenMode = useQuranAudioStore((s) => s.listenMode);
  const position = useQuranAudioStore((s) => s.position);
  const duration = useQuranAudioStore((s) => s.duration);
  const positionUpdatedAt = useQuranAudioStore((s) => s.positionUpdatedAt);
  const positionRate = useQuranAudioStore((s) => s.positionRate);
  const sleepTimerEndsAt = useQuranAudioStore((s) => s.sleepTimerEndsAt);
  const sleepTimerMinutes = useQuranAudioStore((s) => s.sleepTimerMinutes);
  const sleepTimerSurahEnd = useQuranAudioStore((s) => s.sleepTimerSurahEnd);
  const playError = useQuranAudioStore((s) => s.playError);
  const fromDevice = useQuranAudioStore((s) => s.fromDevice);
  const playbackRate = useQuranAudioStore((s) => s.playbackRate);
  const savedForLater = useListenSavedStore((s) => s.saved);
  const toggleSaved = useListenSavedStore((s) => s.toggle);
  // The step rule reads which surahs are saved: a save or delete redraws it.
  const savedRevision = useQuranDownloadStore((s) => s.revision);
  const reciter = useReciterName(queue?.recitationId ?? listenRecitationId);
  // A step plays the chosen voice: its target, press and play all use this one.
  const voice = useListenVoice(listenRecitationId);
  const minutesLeft = useMinutesLeft(sleepTimerEndsAt);

  const surah = playError?.surah ?? currentSurah;
  if (surah === null || (playerState === QURAN_PLAYER_STATE.IDLE && !playError)) return null;

  // Minutes as "45m", "1h" or "1h 30m", in the app's numerals.
  const minutesLabel = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const n = (value: number) => formatNumberToLocale(String(value));
    if (h > 0 && m > 0) return t("quran.listen.timer.hoursMinutes", { h: n(h), m: n(m) });
    if (h > 0) return t("quran.listen.timer.hoursShort", { h: n(h) });
    return t("quran.listen.timer.minutesShort", { m: n(m) });
  };

  const afterSurah: AudioPlayerExtra = {
    key: AUDIO_EXTRA.AFTER_SURAH,
    name: t("audioPlayer.afterSurah.title"),
    value: t(AFTER_SURAH.find(([mode]) => mode === listenMode)?.[1] ?? AFTER_SURAH[0][1]),
    options: AFTER_SURAH.map(([mode, label]) => ({
      key: mode,
      label: t(label),
      selected: mode === listenMode,
      onSelect: () => void quranAudioPlayer.setListenMode(mode),
    })),
  };

  const timerKey = sleepTimerSurahEnd
    ? TIMER_CHOICE.SURAH_END
    : sleepTimerMinutes !== null
      ? String(sleepTimerMinutes)
      : TIMER_CHOICE.OFF;
  const timerValue = sleepTimerSurahEnd
    ? t("quran.listen.timer.endOfSurah")
    : minutesLeft !== null
      ? minutesLabel(minutesLeft)
      : t("quran.listen.timer.off");
  const timer: AudioPlayerExtra = {
    key: AUDIO_EXTRA.TIMER,
    name: t("quran.listen.timer.name"),
    value: timerValue,
    options: [
      {
        key: TIMER_CHOICE.OFF,
        label: t("quran.listen.timer.off"),
        set: () => quranAudioPlayer.setSleepOff(),
      },
      {
        key: TIMER_CHOICE.SURAH_END,
        label: t("quran.listen.timer.endOfSurah"),
        set: () => quranAudioPlayer.setSleepAtSurahEnd(),
      },
      ...TIMER_MINUTES.map((minutes) => ({
        key: String(minutes),
        label: minutesLabel(minutes),
        set: () => quranAudioPlayer.setSleepAfter(minutes),
      })),
    ].map(({ key, label, set }) => ({
      key,
      label,
      selected: key === timerKey,
      onSelect: () => void set(),
    })),
  };

  // Surah steps and the way to the reader belong to Listen's surah playlist.
  const listening = playError !== null || queue?.kind === QURAN_QUEUE_KIND.SURAH;
  // A step waits for the load, and needs a surah to reach.
  const loading = !playError && playerState === QURAN_PLAYER_STATE.LOADING;
  const cannotStep = (step: SurahStep) =>
    loading || quranAudioPlayer.stepTarget(surah, step, offline, voice, savedRevision) === null;
  const title = localizedSurahName(surah);
  const subtitle = fromDevice ? `${reciter} · ${t("audioPlayer.fromDevice")}` : reciter;

  return {
    source: AUDIO_SOURCE.QURAN,
    title,
    named: t("a11y.quran.surah", { name: title }),
    titleIsSurah: true,
    reciter,
    subtitle,
    line: reciter,
    progress: {
      kind: AUDIO_PROGRESS.TIME,
      position,
      duration,
      updatedAt: positionUpdatedAt,
      rate: positionRate,
      onSeek: (seconds) => void quranAudioPlayer.seekTo(seconds),
    },
    onPlay: () => void quranAudioPlayer.resume(),
    onPause: () => void quranAudioPlayer.pause(),
    onStop: () => void quranAudioPlayer.stop(),
    previous: listening
      ? {
          label: t("a11y.quran.listen.prevSurah"),
          disabled: cannotStep(SURAH_STEP.PREVIOUS),
          onPress: () => void quranAudioPlayer.playAdjacent(SURAH_STEP.PREVIOUS, offline, voice),
        }
      : undefined,
    next: listening
      ? {
          label: t("a11y.quran.listen.nextSurah"),
          disabled: cannotStep(SURAH_STEP.NEXT),
          onPress: () => void quranAudioPlayer.playAdjacent(SURAH_STEP.NEXT, offline, voice),
        }
      : undefined,
    onOpenInReader: listening
      ? () => {
          router.navigate(BACK_DESTINATION.QURAN.href);
          void openQuranReminderTarget({ surah });
        }
      : undefined,
    extras: [afterSurah, timer],
    // A saved surah is the surah in the voice that plays it; a queue left from
    // another surah, when a request's voice did not resolve, names no voice.
    save:
      queue?.kind === QURAN_QUEUE_KIND.SURAH && queue.surah === surah
        ? {
            saved: isSaved(savedForLater, { recitationId: queue.recitationId, surah }),
            onToggle: () => toggleSaved({ recitationId: queue.recitationId, surah }),
          }
        : undefined,
    speed: {
      rates: QURAN_PLAYBACK_RATES,
      rate: playbackRate,
      onSelect: (rate) => void quranAudioPlayer.setPlaybackRate(rate),
    },
    ...(playError
      ? {
          state: AUDIO_PLAYER_STATE.ERROR,
          error: {
            title: t("audioPlayer.quran.couldNotPlaySurah"),
            help: t(
              playError.kind === QURAN_PLAY_ERROR.DOWNLOAD
                ? "audioPlayer.quran.downloadUnplayable"
                : "audioPlayer.quran.checkConnection"
            ),
            onRetry: () => void quranAudioPlayer.retry(),
          },
        }
      : { state: STATE_OF[playerState] }),
  };
};

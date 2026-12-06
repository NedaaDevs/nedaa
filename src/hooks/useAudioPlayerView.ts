import { useEffect, useState } from "react";
import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";

import { AUDIO_PLAYER_STATE, AUDIO_SOURCE, SWITCH_NOTE_MS } from "@/constants/AudioPlayer";
import { useAthkarPlayerView } from "@/hooks/useAthkarPlayerView";
import { useAudioOutput } from "@/hooks/useAudioOutput";
import { useQuranPlayerView } from "@/hooks/useQuranPlayerView";
import { type AudioPlayerView, type AudioSource } from "@/types/audioPlayer";

const STOPPED_KEY = {
  [AUDIO_SOURCE.QURAN]: "audioPlayer.stopped.quran",
  [AUDIO_SOURCE.ATHKAR]: "audioPlayer.stopped.athkar",
} as const satisfies Record<AudioSource, ParseKeys>;

/**
 * The audio that plays, Quran or Athkar, or null. For a few seconds after
 * one audio takes over from the other, it notes which one stopped.
 */
export const useAudioPlayerView = (): AudioPlayerView | null => {
  const { t } = useTranslation();
  const quran = useQuranPlayerView();
  const athkar = useAthkarPlayerView();
  const output = useAudioOutput();
  // Live audio outranks a Quran surah kept only to say it failed.
  const view = quran?.state === AUDIO_PLAYER_STATE.ERROR ? (athkar ?? quran) : (quran ?? athkar);
  const source = view?.source ?? null;

  // Read during render: a change of source sets or clears the note at once.
  // Audio that only failed never played, so nothing is said to have stopped.
  const failed = view?.state === AUDIO_PLAYER_STATE.ERROR;
  const [last, setLast] = useState({ source, failed });
  const [stopped, setStopped] = useState<AudioSource | null>(null);
  if (source !== last.source || failed !== last.failed) {
    setLast({ source, failed });
    if (source !== last.source) {
      setStopped(last.source && source && !last.failed ? last.source : null);
    }
  }

  useEffect(() => {
    if (!stopped) return;
    const id = setTimeout(() => setStopped(null), SWITCH_NOTE_MS);
    return () => clearTimeout(id);
  }, [stopped]);

  if (!view) return null;
  if (!stopped || stopped === view.source) return { ...view, output };
  return {
    ...view,
    output,
    note: t("audioPlayer.switched", { stopped: t(STOPPED_KEY[stopped]), title: view.named }),
  };
};

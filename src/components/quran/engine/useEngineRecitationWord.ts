import { useEffect, useMemo, useState } from "react";

import { useWordTimedRecitation } from "@/components/quran/engine/useWordTimedRecitation";
import { RecitationFollowLevel } from "@/enums/quranReader";
import { quranAudioTimings } from "@/services/quran-audio/quranAudioTimings";
import {
  createReadAlongTrack,
  READ_ALONG_STEP,
  type ReadAlongWords,
} from "@/services/quran-audio/readAlongTrack";
import { isAfter } from "@/services/quran-audio/repeatPlan";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { isReaderQueue, QURAN_PLAYER_STATE } from "@/types/quran-audio";
import type { RecitedWord } from "@/utils/recitationFollow";

// The page clamps a tail word to the ayah's last, so every timed word marks.
const ENGINE_WORDS: ReadAlongWords = { last: Number.POSITIVE_INFINITY, has: () => true };

const sameWord = (a: RecitedWord | null, b: RecitedWord) =>
  a != null && a.index === b.index && a.ayah.surah === b.ayah.surah && a.ayah.ayah === b.ayah.ayah;

// The recited word in word follow, held through a pause and into the next
// ayah; null where no word applies, so the page marks the verse.
export const useEngineRecitationWord = (): RecitedWord | null => {
  const enabled = useQuranReaderStore((s) => s.followLevel === RecitationFollowLevel.WORD);
  const readerQueue = useQuranAudioStore((s) => isReaderQueue(s.queue?.kind));
  const recitation = useWordTimedRecitation(enabled && readerQueue);
  const queued = useQuranAudioStore((s) => s.queue?.recitationId ?? null);
  const surah = useQuranAudioStore((s) => s.currentSurah);
  const ayah = useQuranAudioStore((s) => s.currentAyah);
  const playerState = useQuranAudioStore((s) => s.playerState);
  const timed = recitation?.id === queued ? recitation : null;
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loaded = timed != null && loadedId === timed.id;
  // A word belongs to the follow that lit it; a new follow starts unlit.
  const follow = useMemo(() => (loaded ? { timed } : null), [timed, loaded]);
  const [lit, setLit] = useState<{ follow: object; word: RecitedWord | null } | null>(null);

  useEffect(() => {
    if (!timed) return;
    let live = true;
    void quranAudioTimings.load(timed).then((map) => {
      if (live && map) setLoadedId(timed.id);
    });
    return () => {
      live = false;
    };
  }, [timed]);

  useEffect(() => {
    if (!follow || surah == null || ayah == null) return;
    const track = createReadAlongTrack({
      recitationId: follow.timed.id,
      surah,
      ayah,
      startedAt: Date.now(),
    });
    const resolve = (): number => {
      const pos = track.positionAt(useQuranAudioStore.getState(), Date.now());
      const result = track.wordAt(pos, ENGINE_WORDS);
      if (result.step === READ_ALONG_STEP.VERSE) setLit({ follow, word: null });
      if (result.step === READ_ALONG_STEP.WORD) {
        const next = { ayah: { surah, ayah }, index: result.word };
        setLit((held) =>
          held?.follow === follow && sameWord(held.word, next) ? held : { follow, word: next }
        );
      }
      return pos;
    };

    resolve();
    if (playerState !== QURAN_PLAYER_STATE.PLAYING) return;
    // Wake at the next word's start; each progress report re-anchors the wake.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loop = () => {
      const pos = resolve();
      timer = setTimeout(loop, track.wakeAfter(pos, useQuranAudioStore.getState().positionRate));
    };
    loop();
    const unsubscribe = useQuranAudioStore.subscribe((now, prev) => {
      if (now.positionUpdatedAt === prev.positionUpdatedAt) return;
      if (timer) clearTimeout(timer);
      loop();
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [follow, surah, ayah, playerState]);

  // The word holds into the ayah after it; a jump back, as a Repeat's next
  // round, starts unlit.
  const word = follow && lit?.follow === follow ? lit.word : null;
  const ahead = word && surah != null && ayah != null && isAfter(word.ayah, { surah, ayah });
  return ahead ? null : word;
};

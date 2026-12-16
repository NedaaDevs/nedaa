import { useEffect, useMemo, useRef, useState } from "react";

import { useWordTimedRecitation } from "@/components/quran/engine/useWordTimedRecitation";
import { RecitationFollowLevel } from "@/enums/quranReader";
import { READ_ALONG_CROSSED, READ_ALONG_STEP } from "@/enums/readAlong";
import { quranAudioTimings } from "@/services/quran-audio/quranAudioTimings";
import { createReadAlongTrack, type ReadAlongWords } from "@/services/quran-audio/readAlongTrack";
import { isAfter } from "@/services/quran-audio/repeatPlan";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { isReaderQueue, QURAN_PLAYER_STATE } from "@/types/quran-audio";
import type { AyahRef } from "@/utils/mushafAddress";
import { printsAyah, type RecitedWord } from "@/utils/recitationFollow";

// The page clamps a tail word to the ayah's last, so every timed word marks.
const ENGINE_WORDS: ReadAlongWords = { last: Number.POSITIVE_INFINITY, has: () => true };

const sameWord = (a: RecitedWord | null, b: RecitedWord) =>
  a != null && a.index === b.index && a.ayah.surah === b.ayah.surah && a.ayah.ayah === b.ayah.ayah;

// The ayah this reader heard start playing, until a seek moves within it.
const useAyahHeardFromStart = (enabled: boolean) => {
  const heard = useRef<AyahRef | null>(null);
  useEffect(() => {
    heard.current = null;
    if (!enabled) return;
    return useQuranAudioStore.subscribe((now, prev) => {
      if (now.seekVersion !== prev.seekVersion) {
        heard.current = null;
      } else if (
        now.queue !== prev.queue ||
        now.currentSurah !== prev.currentSurah ||
        now.currentAyah !== prev.currentAyah ||
        now.repeat?.round !== prev.repeat?.round
      ) {
        heard.current =
          now.currentSurah != null && now.currentAyah != null
            ? { surah: now.currentSurah, ayah: now.currentAyah }
            : null;
      }
    });
  }, [enabled]);
  return heard;
};

// The recited word in word follow, held through a pause and into the next
// ayah; null where no word applies, so the page marks the verse.
export const useEngineRecitationWord = (): RecitedWord | null => {
  const enabled = useQuranReaderStore((s) => s.followLevel === RecitationFollowLevel.WORD);
  const readerQueue = useQuranAudioStore((s) => isReaderQueue(s.queue?.kind));
  // The reader's recitation is known before it plays, so its timings load early.
  const recitation = useWordTimedRecitation(enabled);
  const queued = useQuranAudioStore((s) => s.queue?.recitationId ?? null);
  const surah = useQuranAudioStore((s) => s.currentSurah);
  const ayah = useQuranAudioStore((s) => s.currentAyah);
  const heard = useAyahHeardFromStart(enabled);
  const timed = readerQueue && recitation?.id === queued ? recitation : null;
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loaded = timed != null && loadedId === timed.id;
  // A word belongs to the follow that lit it; a new follow starts unlit.
  const follow = useMemo(() => (loaded ? { timed } : null), [timed, loaded]);
  const [lit, setLit] = useState<{ follow: object; word: RecitedWord | null } | null>(null);

  useEffect(() => {
    if (!recitation) return;
    let live = true;
    void quranAudioTimings.load(recitation).then((map) => {
      if (live && map) setLoadedId(recitation.id);
    });
    return () => {
      live = false;
    };
  }, [recitation]);

  useEffect(() => {
    if (!follow || surah == null || ayah == null) return;
    const makeTrack = (fromStart: boolean) =>
      createReadAlongTrack({
        recitationId: follow.timed.id,
        surah,
        ayah,
        startedAt: 0,
        crossed: READ_ALONG_CROSSED.WALK,
        fromStart,
      });
    // An ayah heard from its start lights each word, even when its timings land mid-ayah.
    const start = heard.current;
    let track = makeTrack(start != null && start.surah === surah && start.ayah === ayah);
    const resolve = (state: ReturnType<typeof useQuranAudioStore.getState>): number => {
      const now = Date.now();
      const pos = state.ayahPositionReady ? track.positionAt(state, now) : 0;
      const playing = state.playerState === QURAN_PLAYER_STATE.PLAYING;
      const result = track.wordAt(pos, ENGINE_WORDS, { now, playing });
      if (result.step === READ_ALONG_STEP.VERSE) setLit({ follow, word: null });
      if (result.step === READ_ALONG_STEP.WORD) {
        const next = { ayah: { surah, ayah }, index: result.word };
        setLit((held) =>
          held?.follow === follow && sameWord(held.word, next) ? held : { follow, word: next }
        );
      }
      return pos;
    };

    // Wake at the next word's start while playback advances.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loop = () => {
      const state = useQuranAudioStore.getState();
      const pos = resolve(state);
      if (state.playerState === QURAN_PLAYER_STATE.PLAYING && state.ayahPositionReady) {
        timer = setTimeout(loop, track.wakeAfter(pos, state.positionRate));
      }
    };
    loop();
    const unsubscribe = useQuranAudioStore.subscribe((now, prev) => {
      if (now.currentSurah !== surah || now.currentAyah !== ayah) {
        if (timer) clearTimeout(timer);
        return;
      }
      const replayed = now.queue !== prev.queue;
      const seeked = now.seekVersion !== prev.seekVersion;
      const wrapped = now.repeat != null && now.repeat.round !== prev.repeat?.round;
      const restarted = replayed || seeked || wrapped;
      const progressChanged =
        now.positionUpdatedAt !== prev.positionUpdatedAt ||
        now.position !== prev.position ||
        now.positionRate !== prev.positionRate ||
        now.ayahPositionReady !== prev.ayahPositionReady;
      if (!restarted && !progressChanged && now.playerState === prev.playerState) return;
      if (timer) clearTimeout(timer);
      if (restarted) {
        track = makeTrack(!seeked);
        setLit({ follow, word: null });
      }
      // A stop looks once too, so a walk ends on the due word.
      loop();
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [follow, surah, ayah, heard]);

  // The word holds into the ayah after it; a jump back, as a Repeat's next
  // round, starts unlit.
  const word = follow && lit?.follow === follow ? lit.word : null;
  const ahead = word && surah != null && ayah != null && isAfter(word.ayah, { surah, ayah });
  return ahead ? null : word;
};

// The recited word for each page: only a page that prints its ayah gets it, so
// the other pages keep their props as the word moves.
export const useRecitedWordOn = () => {
  const word = useEngineRecitationWord();
  const index = getEnginePageIndex();
  return (page: number): RecitedWord | null =>
    word && index && printsAyah(index, page, word.ayah) ? word : null;
};

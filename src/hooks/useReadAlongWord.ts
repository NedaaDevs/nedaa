import { useEffect, useRef, useState } from "react";

import { useQuranStore } from "@/stores/quran";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_GRANULARITY, QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";
import type { QuranRecitation } from "@/types/quran-audio";
import type { GlyphBound } from "@/types/quran";
import { ReadAlongGranularity } from "@/enums/quran";
import { READ_ALONG_CROSSED, READ_ALONG_HOLD, READ_ALONG_STEP } from "@/enums/readAlong";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { createReadAlongTrack, type ReadAlongTrack } from "@/services/quran-audio/readAlongTrack";
import { quranAudioTimings } from "@/services/quran-audio/quranAudioTimings";
import { QuranContentDB } from "@/services/quran-content-db";
import { AppLogger } from "@/utils/appLogger";

// Diagnoses why an ayah highlights per-word vs falls back to the whole-verse tint.
// Logged once per recitation-resolve and once per ayah (not per tick) to stay quiet.
const log = AppLogger.create("quran-readalong");

// Drives the per-word read-along highlight. Loads the reader recitation's word
// timings + the current ayah's word glyphs, then on a light interval maps the
// interpolated playback position to a word and publishes it to the reader store
// (`readAlongWord`). No-op unless read-along is on and an ayah-granular recitation
// is playing; when timings are missing it simply publishes nothing and the reader
// falls back to tinting the whole ayah. Mount once in the reader.
export const useReadAlongWord = () => {
  const readAlong = useQuranStore((s) => s.readAlong);
  const granularity = useQuranStore((s) => s.readAlongGranularity);
  const version = useQuranStore((s) => s.currentVersion);
  const setReadAlongWord = useQuranStore((s) => s.setReadAlongWord);
  const setReadAlongVerse = useQuranStore((s) => s.setReadAlongVerse);

  const readerRecitationId = useQuranAudioStore((s) => s.readerRecitationId);
  const currentSurah = useQuranAudioStore((s) => s.currentSurah);
  const currentAyah = useQuranAudioStore((s) => s.currentAyah);
  const playerState = useQuranAudioStore((s) => s.playerState);
  const queueKind = useQuranAudioStore((s) => s.queue?.kind);

  // Word-level highlighting runs only when read-along is on AND the user chose
  // word granularity; in verse mode this hook stays idle and the reader shows the
  // whole-ayah tint.
  const wordMode = readAlong && granularity === ReadAlongGranularity.WORD;

  // Surface the gate inputs so a device run shows why word mode is (in)active.
  useEffect(() => {
    log.i("Mode", `readAlong=${readAlong} granularity=${granularity} → wordMode=${wordMode}`);
  }, [readAlong, granularity, wordMode]);

  const [recitation, setRecitation] = useState<QuranRecitation | null>(null);
  // The current ayah's glyphs keyed by canonical QPC word index, plus the highest
  // index — timing indices past it are trailing surplus (= the ayah has ended).
  const wordsRef = useRef<Map<number, GlyphBound>>(new Map());
  const maxWordRef = useRef(0);
  // The playing ayah's tracking; a new glyph set lights its word again.
  const trackRef = useRef<ReadAlongTrack | null>(null);
  // Mirrors the published `readAlongVerse` so we only write it on change (not per tick).
  const verseRef = useRef(false);
  // Fallback reasons already logged for the current ayah, so each distinct reason
  // logs once (not per 120ms tick).
  const loggedRef = useRef<Set<string>>(new Set());

  // Resolve the reader (ayah-granular) recitation and warm its word timings.
  // (A stale recitation while word mode is off is harmless — the tick effect
  // below guards on `wordMode` — so no synchronous reset here.)
  useEffect(() => {
    if (!wordMode) return;
    let alive = true;
    quranReciterRegistry.getRecitationById(readerRecitationId).then((rec) => {
      if (!alive) return;
      const eligible = rec && rec.granularity === QURAN_GRANULARITY.AYAH ? rec : null;
      log.i(
        "Recitation",
        `reader=${readerRecitationId} gran=${rec?.granularity ?? "missing"} eligible=${!!eligible} timings=${!!eligible?.timings}`
      );
      setRecitation(eligible);
      if (eligible) void quranAudioTimings.load(eligible);
    });
    return () => {
      alive = false;
    };
  }, [wordMode, readerRecitationId]);

  // Load the current ayah's word glyphs on ayah change, keyed by their canonical
  // QPC word index (timing indices map onto it directly).
  useEffect(() => {
    wordsRef.current = new Map();
    maxWordRef.current = 0;
    trackRef.current?.forget();
    if (!wordMode || currentSurah == null || currentAyah == null) return;
    let alive = true;
    QuranContentDB.getAyahWordGlyphs(version, currentSurah, currentAyah).then((ws) => {
      if (!alive) return;
      const map = new Map<number, GlyphBound>();
      let max = 0;
      for (const g of ws) {
        map.set(g.wordIndex, g);
        if (g.wordIndex > max) max = g.wordIndex;
      }
      wordsRef.current = map;
      maxWordRef.current = max;
    });
    return () => {
      alive = false;
    };
  }, [wordMode, version, currentSurah, currentAyah]);

  // Interpolate position → word index → glyph → store. Ticks only while PLAYING;
  // paused/loading resolves once and holds. Position from the previous ayah is
  // stale until the next progress tick, so the new ayah is treated as at 0 until
  // `positionUpdatedAt` catches up — otherwise the highlight would jump to the
  // last word of the new ayah at every boundary.
  useEffect(() => {
    if (
      !wordMode ||
      !recitation ||
      currentSurah == null ||
      currentAyah == null ||
      queueKind === QURAN_QUEUE_KIND.SURAH // a Listen (gapless) session — not the reader's
    ) {
      setReadAlongWord(null);
      return;
    }
    // The previous ayah's last word stays lit through the track change — the gap
    // between ayahs is the reciter's breath, and a dark flash there reads as a
    // glitch. It swaps to the new ayah's word 1 once recitation resumes.
    setReadAlongVerse(false);
    verseRef.current = false;
    loggedRef.current.clear();
    const makeTrack = (startedAt: number) =>
      createReadAlongTrack({
        recitationId: recitation.id,
        surah: currentSurah,
        ayah: currentAyah,
        startedAt,
        crossed: READ_ALONG_CROSSED.SKIP,
      });
    let track = makeTrack(Date.now());
    trackRef.current = track;
    const words = {
      get last() {
        return maxWordRef.current;
      },
      has: (word: number) => wordsRef.current.has(word),
    };

    const resolve = (): number => {
      // Publish the whole-ayah fallback flag only on change (avoids per-tick sets).
      const setVerse = (on: boolean) => {
        if (verseRef.current === on) return;
        verseRef.current = on;
        setReadAlongVerse(on);
      };
      const now = Date.now();
      const state = useQuranAudioStore.getState();
      const pos = track.positionAt(state, now);

      // Each fallback reason logs once per ayah (not per tick), so a device run
      // shows exactly why an ayah isn't tracking per-word.
      const a = `${currentSurah}:${currentAyah}`;
      const logOnce = (reason: string, msg: string) => {
        if (loggedRef.current.has(reason)) return;
        loggedRef.current.add(reason);
        log.i("Word", msg);
      };

      // Timing word indices and glyph wordIndex share the QPC enumeration (identity
      // for words 1..N, verified across all 6236 ayahs) — no count reconciliation.
      if (wordsRef.current.size === 0) {
        // Glyphs still loading — show nothing (no flash), not the verse fallback.
        logOnce("no-glyphs", `${a} waiting — glyphs not loaded yet`);
        return pos;
      }
      const playing = state.playerState === QURAN_PLAYER_STATE.PLAYING;
      const result = track.wordAt(pos, words, { now, playing });
      if (result.restarted) {
        loggedRef.current.clear();
        logOnce("replay", `${a} looped — restarting word tracking`);
      }
      switch (result.step) {
        case READ_ALONG_STEP.LOADING:
        case READ_ALONG_STEP.VERSE: {
          // No word entry → whole-ayah fallback once timings are loaded; until then
          // it's still loading, so show nothing.
          const loaded = result.step === READ_ALONG_STEP.VERSE;
          setVerse(loaded);
          // Release the previous ayah's held word — word rects outrank the verse
          // tint, so a lingering hold would mask this ayah's fallback entirely.
          if (loaded && !loggedRef.current.has("released-held")) {
            loggedRef.current.add("released-held");
            setReadAlongWord(null);
          }
          logOnce(
            "no-timings",
            `${a} ${loaded ? "verse — no timings" : "waiting — timings loading"}`
          );
          return pos;
        }
        case READ_ALONG_STEP.HOLD:
          if (result.reason === READ_ALONG_HOLD.BEFORE_FIRST) {
            logOnce("before-first", `${a} waiting — pos ${Math.round(pos)}ms before first word`);
          } else if (result.reason === READ_ALONG_HOLD.TAIL) {
            logOnce(
              "tail",
              `${a} tail segment w${result.timed} > ${maxWordRef.current} — holding last`
            );
          } else if (result.reason === READ_ALONG_HOLD.NO_WORD) {
            logOnce("oob", `${a} word ${result.timed} has no glyph — holding`);
          }
          return pos;
        case READ_ALONG_STEP.WORD:
          break;
      }
      const wordIndex = result.word;
      const glyph = wordsRef.current.get(wordIndex);
      if (!glyph) return pos;
      setVerse(false); // tracking a word → not the whole-ayah fallback
      // Logs on every word advance (not per tick) so a device run shows the
      // word-by-word tracking: which word, playback position, page/line.
      log.d(
        "Word",
        `${currentSurah}:${currentAyah} w${wordIndex}/${maxWordRef.current} @${Math.round(pos)}ms p${glyph.page} l${glyph.line}`
      );
      setReadAlongWord({
        surah: currentSurah,
        ayah: currentAyah,
        wordIndex,
        page: glyph.page,
        line: glyph.line,
        x: glyph.x,
        y: glyph.y,
        width: glyph.width,
        height: glyph.height,
      });
      return pos;
    };

    resolve();

    // Wake exactly at the next word boundary; fall back to a coarse tick while no
    // boundary is known. Each player progress event re-anchors the schedule, so a
    // position correction moves the next wake-up instead of waiting out a stale one.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const loop = () => {
      const pos = resolve();
      timer = setTimeout(loop, track.wakeAfter(pos, useQuranAudioStore.getState().positionRate));
    };
    if (playerState === QURAN_PLAYER_STATE.PLAYING) loop();
    const unsubscribe = useQuranAudioStore.subscribe((now, prev) => {
      if (now.currentSurah !== currentSurah || now.currentAyah !== currentAyah) {
        if (timer) clearTimeout(timer);
        return;
      }
      const seeked = now.seekVersion !== prev.seekVersion;
      if (!seeked && now.positionUpdatedAt === prev.positionUpdatedAt) return;
      if (seeked) {
        track = makeTrack(now.positionUpdatedAt);
        trackRef.current = track;
      }
      if (timer) clearTimeout(timer);
      if (playerState === QURAN_PLAYER_STATE.PLAYING) loop();
      else if (seeked) resolve();
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    };
  }, [
    wordMode,
    recitation,
    currentSurah,
    currentAyah,
    playerState,
    queueKind,
    setReadAlongWord,
    setReadAlongVerse,
  ]);
};

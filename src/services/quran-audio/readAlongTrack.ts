import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { timingsAheadOfAudioMs } from "@/constants/ReadAlong";
import {
  READ_ALONG_CROSSED,
  READ_ALONG_HOLD,
  READ_ALONG_STEP,
  type ReadAlongHold,
} from "@/enums/readAlong";
import { quranAudioTimings } from "@/services/quran-audio/quranAudioTimings";
import { QURAN_PLAYER_STATE, type QuranPlayerState } from "@/types/quran-audio";

// The wake-up for an ayah with no known next word boundary.
export const FALLBACK_TICK_MS = 250;

// MIN yields a frame for a boundary already due; MAX rechecks a long gap.
const MIN_WAKE_MS = 16;
const MAX_WAKE_MS = 1000;
// Fire just past the boundary so the position lands inside the new word's window.
const BOUNDARY_SLACK_MS = 8;

// A highlight that slightly leads the audio reads as simultaneous; one that
// trails reads as laggy. Covers the timer, store and render latency between the
// computed position and the drawn word.
export const HIGHLIGHT_LEAD_MS = 40;

// The aligner gives each file's leading silence to word 1 (its start is ~0 ms),
// so word 1 lights only once playback passes this mark.
export const FIRST_WORD_LEAD_IN_MS = 450;

// A backward occurrence jump this close to the track start is a repeat replay; a later
// drop is interpolation jitter.
export const REPLAY_WINDOW_MS = 2000;

// A walked word stays lit this long, about seven frames at 60 Hz, so a catch-up
// reads as the mark moving word by word rather than as a skipped word.
export const CROSSED_WORD_MS = 120;

// A progress anchor this far below the best one is a seek or loop, not a late
// event: no bridge delay is seconds long.
export const ANCHOR_RESET_MS = 2000;

const MS_PER_SECOND = 1000;

export type ReadAlongResult = (
  | { step: typeof READ_ALONG_STEP.LOADING | typeof READ_ALONG_STEP.VERSE }
  | {
      step: typeof READ_ALONG_STEP.HOLD;
      reason: ReadAlongHold;
      // The word kept lit, and the timed word at the position (null before word 1).
      word: number;
      timed: number | null;
    }
  | { step: typeof READ_ALONG_STEP.WORD; word: number }
) & {
  // A repeat replay restarted the ayah's tracking.
  restarted: boolean;
};

/** The player's last report, as the audio store keeps it (seconds). */
export type ReadAlongProgress = {
  position: number;
  duration: number;
  positionUpdatedAt: number;
  positionRate: number;
  syntheticResume?: boolean;
  playerState: QuranPlayerState;
};

/** The words the caller can light in the ayah. */
export type ReadAlongWords = {
  // The ayah's last word: a timing index past it is the recitation's tail.
  last: number;
  has: (word: number) => boolean;
};

/** When a look happens, and whether the audio runs. */
export type ReadAlongLook = { now: number; playing: boolean };

type TrackOf = {
  recitationId: string;
  surah: number;
  ayah: number;
  startedAt: number;
} & (
  | { crossed: typeof READ_ALONG_CROSSED.SKIP }
  // fromStart: the ayah sounded from its first word, so the walk starts there.
  | { crossed: typeof READ_ALONG_CROSSED.WALK; fromStart: boolean }
);

// One ayah's word tracking: report + clock → audio position → word to light.
// Create one per ayah, when it starts playing.
export const createReadAlongTrack = (of: TrackOf) => {
  const { recitationId, surah, ayah, startedAt } = of;
  const walks = of.crossed === READ_ALONG_CROSSED.WALK;
  // Timings that run ahead of the audio are read at a position that far back.
  const timingsAhead = timingsAheadOfAudioMs(recitationId);
  // Word 1's lead-in mark on the timings' clock.
  const leadInEnd = FIRST_WORD_LEAD_IN_MS - timingsAhead;
  // The best progress anchor: position − rate × receipt time. A late event pairs
  // a stale position with a fresh stamp, so the highest anchor is the least late.
  let bestAnchor = -Infinity;
  let anchorRate = AUDIO_NORMAL_RATE;
  // The first native report can correct a synthetic resume anchor.
  let provisional = false;
  let lastWord = -1;
  let lastOccurrence = -1;
  // A walk lights every word the audio crossed, from the ayah's start or once
  // a word has lit; until then the word at the position lights directly.
  let walking = of.crossed === READ_ALONG_CROSSED.WALK && of.fromStart;
  // The clock when the walk lit the word it holds; null once the walk is level.
  let steppedAt: number | null = null;
  let lookedAt = 0;

  // The position on the timings' clock in ms: the audio position less the
  // recitation's timings lead, plus HIGHLIGHT_LEAD_MS. A report from before
  // this ayah started belongs to the previous track and reads as 0.
  const positionAt = (progress: ReadAlongProgress, now: number): number => {
    let pos = 0;
    if (progress.positionUpdatedAt >= startedAt) {
      if (progress.playerState === QURAN_PLAYER_STATE.PLAYING) {
        // A new speed rebases the anchor at the report's stamp, so a late
        // report's correction carries over.
        if (progress.positionRate !== anchorRate) {
          bestAnchor += (anchorRate - progress.positionRate) * progress.positionUpdatedAt;
        }
        anchorRate = progress.positionRate;
        const anchor = progress.position * MS_PER_SECOND - anchorRate * progress.positionUpdatedAt;
        if (
          progress.syntheticResume ||
          provisional ||
          anchor > bestAnchor ||
          anchor < bestAnchor - ANCHOR_RESET_MS
        ) {
          bestAnchor = anchor;
        }
        provisional = progress.syntheticResume === true;
        pos = bestAnchor + anchorRate * now;
      } else {
        // A pause breaks the position's tie to the clock.
        bestAnchor = -Infinity;
        provisional = false;
        pos = progress.position * MS_PER_SECOND;
      }
    }
    pos = Math.max(0, pos);
    if (progress.duration > 0) pos = Math.min(pos, progress.duration * MS_PER_SECOND);
    return pos - timingsAhead + HIGHLIGHT_LEAD_MS * progress.positionRate;
  };

  // Catch up in audio order, even when two occurrences name the same word.
  const crossedBefore = (due: number, words: ReadAlongWords) => {
    for (let index = lastOccurrence + 1; index < due; index++) {
      const word = quranAudioTimings.wordAtOccurrenceIndex(recitationId, surah, ayah, index);
      if (word != null && word !== lastWord && word <= words.last && words.has(word)) {
        return { index, word };
      }
    }
    return null;
  };

  // The word to light at `pos`. Held words: before word 1, word 1 in its
  // lead-in, a backward jump past the replay window, the timings' tail, a
  // walked word's frames. While the audio stops, the walk lights the due word.
  const wordAt = (pos: number, words: ReadAlongWords, look: ReadAlongLook): ReadAlongResult => {
    lookedAt = look.now;
    if (!quranAudioTimings.hasTimeline(recitationId, surah, ayah)) {
      return {
        step: quranAudioTimings.isLoaded(recitationId)
          ? READ_ALONG_STEP.VERSE
          : READ_ALONG_STEP.LOADING,
        restarted: false,
      };
    }
    const due = quranAudioTimings.occurrenceAt(recitationId, surah, ayah, pos);
    const hold = (reason: ReadAlongHold, restarted = false): ReadAlongResult => ({
      step: READ_ALONG_STEP.HOLD,
      reason,
      word: lastWord,
      timed: due?.word ?? null,
      restarted,
    });
    if (look.playing && steppedAt != null && look.now - steppedAt < CROSSED_WORD_MS) {
      return hold(READ_ALONG_HOLD.WALK_STEP);
    }
    steppedAt = null;
    if (due == null) return hold(READ_ALONG_HOLD.BEFORE_FIRST);
    const { index, word } = due;
    if (word === 1 && lastWord === -1 && pos < leadInEnd) {
      return hold(READ_ALONG_HOLD.LEAD_IN);
    }
    let restarted = false;
    if (index < lastOccurrence) {
      // A stopped position is the last report, which can trail the lit word.
      if (pos >= REPLAY_WINDOW_MS || (walks && !look.playing)) {
        return hold(READ_ALONG_HOLD.JITTER);
      }
      lastWord = -1;
      lastOccurrence = -1;
      restarted = true;
    }
    const crossed = walking && look.playing ? crossedBefore(index, words) : null;
    if (crossed != null) {
      lastWord = crossed.word;
      lastOccurrence = crossed.index;
      steppedAt = look.now;
      return { step: READ_ALONG_STEP.WORD, word: crossed.word, restarted };
    }
    lastOccurrence = index;
    if (word > words.last) return hold(READ_ALONG_HOLD.TAIL, restarted);
    if (!words.has(word)) return hold(READ_ALONG_HOLD.NO_WORD, restarted);
    if (word === lastWord) return hold(READ_ALONG_HOLD.SAME, restarted);
    lastWord = word;
    walking = walks;
    return { step: READ_ALONG_STEP.WORD, word, restarted };
  };

  // Clock ms from the last look until the walked word's frames pass, the next
  // word starts after `pos`, or, in a walk, word 1's lead-in ends; audio ms
  // pass `rate` times as fast as the clock's.
  const wakeAfter = (pos: number, rate: number): number => {
    if (steppedAt != null) return Math.max(steppedAt + CROSSED_WORD_MS - lookedAt, MIN_WAKE_MS);
    let next = quranAudioTimings.nextWordStartAfter(recitationId, surah, ayah, pos);
    if (next == null) return FALLBACK_TICK_MS;
    if (walks && lastWord === -1 && pos < leadInEnd) {
      next = Math.min(next, leadInEnd);
    }
    return Math.min(Math.max((next - pos) / rate + BOUNDARY_SLACK_MS, MIN_WAKE_MS), MAX_WAKE_MS);
  };

  // The next word lights even if it is the one lit now, without walking to it.
  const forget = () => {
    lastWord = -1;
    lastOccurrence = -1;
    walking = false;
    steppedAt = null;
  };

  return { positionAt, wordAt, wakeAfter, forget };
};

export type ReadAlongTrack = ReturnType<typeof createReadAlongTrack>;

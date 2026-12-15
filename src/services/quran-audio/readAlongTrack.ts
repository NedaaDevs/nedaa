import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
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
// trails reads as laggy. Covers event, bridge and render latency.
export const HIGHLIGHT_LEAD_MS = 110;

// The aligner gives each file's leading silence to word 1 (its start is ~0 ms),
// so word 1 lights only once playback passes this mark.
export const FIRST_WORD_LEAD_IN_MS = 450;

// A word-index drop this close to the track start is a repeat replay; a later
// drop is interpolation jitter.
export const REPLAY_WINDOW_MS = 2000;

// A progress anchor this far below the best one is a seek or loop, not a late
// event: no bridge delay is seconds long.
export const ANCHOR_RESET_MS = 2000;

const MS_PER_SECOND = 1000;

/** What a position means for the ayah's word highlight. */
export const READ_ALONG_STEP = {
  // The recitation's timings are still loading.
  LOADING: "loading",
  // The timings are loaded and hold no words for this ayah.
  VERSE: "verse",
  // The lit word stays lit; `reason` says why.
  HOLD: "hold",
  // A new word is recited.
  WORD: "word",
} as const;
export type ReadAlongStep = (typeof READ_ALONG_STEP)[keyof typeof READ_ALONG_STEP];

/** Why the lit word stays lit. */
export const READ_ALONG_HOLD = {
  BEFORE_FIRST: "before-first",
  LEAD_IN: "lead-in",
  JITTER: "jitter",
  TAIL: "tail",
  NO_WORD: "no-word",
  SAME: "same",
} as const;
export type ReadAlongHold = (typeof READ_ALONG_HOLD)[keyof typeof READ_ALONG_HOLD];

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
  playerState: QuranPlayerState;
};

/** The words the caller can light in the ayah. */
export type ReadAlongWords = {
  // The ayah's last word: a timing index past it is the recitation's tail.
  last: number;
  has: (word: number) => boolean;
};

type TrackOf = { recitationId: string; surah: number; ayah: number; startedAt: number };

// One ayah's word tracking: report + clock → audio position → word to light.
// Create one per ayah, when it starts playing.
export const createReadAlongTrack = ({ recitationId, surah, ayah, startedAt }: TrackOf) => {
  // The best progress anchor: position − rate × receipt time. A late event pairs
  // a stale position with a fresh stamp, so the highest anchor is the least late.
  let bestAnchor = -Infinity;
  let anchorRate = AUDIO_NORMAL_RATE;
  let lastWord = -1;

  // The audio position in ms, led by HIGHLIGHT_LEAD_MS. A report from before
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
        if (anchor > bestAnchor || anchor < bestAnchor - ANCHOR_RESET_MS) bestAnchor = anchor;
        pos = bestAnchor + anchorRate * now;
      } else {
        // A pause breaks the position's tie to the clock.
        bestAnchor = -Infinity;
        pos = progress.position * MS_PER_SECOND;
      }
    }
    pos = Math.max(0, pos);
    if (progress.duration > 0) pos = Math.min(pos, progress.duration * MS_PER_SECOND);
    return pos + HIGHLIGHT_LEAD_MS * progress.positionRate;
  };

  // The word to light at `pos`. Held words: before word 1, word 1 in its
  // lead-in, a backward jump past the replay window, the timings' tail.
  const wordAt = (pos: number, words: ReadAlongWords): ReadAlongResult => {
    if (quranAudioTimings.ayahWordCount(recitationId, surah, ayah) === 0) {
      return {
        step: quranAudioTimings.isLoaded(recitationId)
          ? READ_ALONG_STEP.VERSE
          : READ_ALONG_STEP.LOADING,
        restarted: false,
      };
    }
    const word = quranAudioTimings.wordAt(recitationId, surah, ayah, pos);
    const hold = (reason: ReadAlongHold, restarted = false): ReadAlongResult => ({
      step: READ_ALONG_STEP.HOLD,
      reason,
      word: lastWord,
      timed: word,
      restarted,
    });
    if (word == null) return hold(READ_ALONG_HOLD.BEFORE_FIRST);
    if (word === 1 && lastWord === -1 && pos < FIRST_WORD_LEAD_IN_MS) {
      return hold(READ_ALONG_HOLD.LEAD_IN);
    }
    let restarted = false;
    if (word < lastWord) {
      if (pos >= REPLAY_WINDOW_MS) return hold(READ_ALONG_HOLD.JITTER);
      lastWord = -1;
      restarted = true;
    }
    if (word > words.last) return hold(READ_ALONG_HOLD.TAIL, restarted);
    if (!words.has(word)) return hold(READ_ALONG_HOLD.NO_WORD, restarted);
    if (word === lastWord) return hold(READ_ALONG_HOLD.SAME, restarted);
    lastWord = word;
    return { step: READ_ALONG_STEP.WORD, word, restarted };
  };

  // Clock ms until the next word starts after `pos`; audio ms pass `rate`
  // times as fast as the clock's.
  const wakeAfter = (pos: number, rate: number): number => {
    const next = quranAudioTimings.nextWordStartAfter(recitationId, surah, ayah, pos);
    if (next == null) return FALLBACK_TICK_MS;
    return Math.min(Math.max((next - pos) / rate + BOUNDARY_SLACK_MS, MIN_WAKE_MS), MAX_WAKE_MS);
  };

  // The next word lights even if it is the one lit now.
  const forget = () => {
    lastWord = -1;
  };

  return { positionAt, wordAt, wakeAfter, forget };
};

export type ReadAlongTrack = ReturnType<typeof createReadAlongTrack>;

jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { READ_ALONG_CROSSED, READ_ALONG_HOLD, READ_ALONG_STEP } from "@/enums/readAlong";
import { quranAudioTimings } from "@/services/quran-audio/quranAudioTimings";
import {
  createReadAlongTrack,
  CROSSED_WORD_MS,
  FALLBACK_TICK_MS,
  FIRST_WORD_LEAD_IN_MS,
  HIGHLIGHT_LEAD_MS,
  type ReadAlongLook,
  type ReadAlongProgress,
  type ReadAlongWords,
} from "@/services/quran-audio/readAlongTrack";
import { answerTimingsFetch, timedRecitation } from "@/test-helpers/quranTimings";
import { QURAN_PLAYER_STATE, type WordSegment } from "@/types/quran-audio";
/* eslint-enable import/first */

const RECITATION = "track-fixture";
const UNLOADED = "never-loaded";
const START = 100_000;

// Word 1 opens with the file's leading silence; word 4 is the timings' tail.
// Word 1 ends before word 2 starts: a gap-free ayah keeps the verse mark.
const AYAH: WordSegment[] = [
  [1, 0, 950],
  [2, 1000, 2500],
  [3, 2500, 4000],
  [4, 4000, 4200],
];
const LATE_START: WordSegment[] = [
  [1, 300, 850],
  [2, 900, 1500],
];

const ALL_WORDS: ReadAlongWords = { last: 4, has: () => true };
const THREE_WORDS: ReadAlongWords = { last: 3, has: () => true };

const trackOf = (ayah = 1, recitationId = RECITATION, fromStart = false) =>
  createReadAlongTrack({
    recitationId,
    surah: 1,
    ayah,
    startedAt: START,
    crossed: READ_ALONG_CROSSED.WALK,
    fromStart,
  });
const skippingTrack = () =>
  createReadAlongTrack({
    recitationId: RECITATION,
    surah: 1,
    ayah: 1,
    startedAt: START,
    crossed: READ_ALONG_CROSSED.SKIP,
  });

// A look while the audio runs, `now` ms into the clock.
const playing = (now = 0): ReadAlongLook => ({ now, playing: true });
const stopped = (now = 0): ReadAlongLook => ({ now, playing: false });

const report = (over: Partial<ReadAlongProgress>): ReadAlongProgress => ({
  position: 0,
  duration: 60,
  positionUpdatedAt: START,
  positionRate: 1,
  playerState: QURAN_PLAYER_STATE.PLAYING,
  ...over,
});

// Minshawi Murattal 2:61, verified against QUL and Nedaa's CDN mirror.
const MINSHAWI_2_61_REPEAT: WordSegment[] = [
  [10, 9000, 9720],
  [11, 10050, 10150],
  [12, 10840, 11160],
  [10, 12520, 13080],
  [11, 13370, 13470],
  [12, 14120, 14400],
  [13, 14600, 15320],
];

beforeAll(async () => {
  answerTimingsFetch({ "1:1": AYAH, "1:2": LATE_START, "2:61": MINSHAWI_2_61_REPEAT });
  await quranAudioTimings.load(timedRecitation(RECITATION));
});

// Each row walks one ayah's track through positions; a row lists each result.
type Step = [pos: number, step: string, word?: number, reason?: string, timed?: number];

describe("createReadAlongTrack wordAt", () => {
  it.each<[string, number, ReadAlongWords, Step[]]>([
    [
      "lights words in order and holds the same word",
      1,
      ALL_WORDS,
      [
        [600, READ_ALONG_STEP.WORD, 1],
        [800, READ_ALONG_STEP.HOLD, 1, READ_ALONG_HOLD.SAME],
        [1200, READ_ALONG_STEP.WORD, 2],
        [3000, READ_ALONG_STEP.WORD, 3],
      ],
    ],
    [
      "waits through word 1's lead-in",
      1,
      ALL_WORDS,
      [
        [200, READ_ALONG_STEP.HOLD, -1, READ_ALONG_HOLD.LEAD_IN],
        [449, READ_ALONG_STEP.HOLD, -1, READ_ALONG_HOLD.LEAD_IN],
        [450, READ_ALONG_STEP.WORD, 1],
      ],
    ],
    [
      "holds before the first timed word",
      2,
      ALL_WORDS,
      [
        [100, READ_ALONG_STEP.HOLD, -1, READ_ALONG_HOLD.BEFORE_FIRST],
        [500, READ_ALONG_STEP.WORD, 1],
      ],
    ],
    [
      "holds the last word through the tail",
      1,
      THREE_WORDS,
      [
        [3000, READ_ALONG_STEP.WORD, 3],
        [4100, READ_ALONG_STEP.HOLD, 3, READ_ALONG_HOLD.TAIL, 4],
        [9000, READ_ALONG_STEP.HOLD, 3, READ_ALONG_HOLD.TAIL],
      ],
    ],
    [
      "holds a backward jump past the replay window",
      1,
      ALL_WORDS,
      [
        [3000, READ_ALONG_STEP.WORD, 3],
        [2400, READ_ALONG_STEP.HOLD, 3, READ_ALONG_HOLD.JITTER],
      ],
    ],
    [
      "holds a word the caller cannot light",
      1,
      { last: 4, has: (word) => word !== 2 },
      [
        [600, READ_ALONG_STEP.WORD, 1],
        [1200, READ_ALONG_STEP.HOLD, 1, READ_ALONG_HOLD.NO_WORD, 2],
      ],
    ],
  ])("%s", (_, ayah, words, steps) => {
    const track = trackOf(ayah);
    for (const [pos, step, word, reason, timed] of steps) {
      const result = track.wordAt(pos, words, playing());
      expect({ pos, ...result }).toMatchObject({
        pos,
        step,
        ...(word === undefined ? {} : { word }),
        ...(reason === undefined ? {} : { reason }),
        ...(timed === undefined ? {} : { timed }),
      });
    }
  });

  it("restarts on a repeat replay near the track start", () => {
    const track = trackOf();
    expect(track.wordAt(1200, ALL_WORDS, playing())).toMatchObject({
      step: READ_ALONG_STEP.WORD,
      word: 2,
    });
    expect(track.wordAt(600, ALL_WORDS, playing())).toMatchObject({
      step: READ_ALONG_STEP.WORD,
      word: 1,
      restarted: true,
    });
    expect(track.wordAt(1200, ALL_WORDS, playing())).toMatchObject({ word: 2, restarted: false });
  });

  it.each([READ_ALONG_CROSSED.SKIP, READ_ALONG_CROSSED.WALK])(
    "follows Minshawi's repeated words in 2:61 with %s",
    (crossed) => {
      const track = createReadAlongTrack({
        recitationId: RECITATION,
        surah: 2,
        ayah: 61,
        startedAt: START,
        ...(crossed === READ_ALONG_CROSSED.WALK ? { crossed, fromStart: true } : { crossed }),
      });
      const words = { last: 13, has: () => true };
      const lit = MINSHAWI_2_61_REPEAT.map(([, start], i) =>
        track.wordAt(start, words, playing(i * 250))
      );
      expect(lit.map(({ step }) => step)).toEqual(Array(7).fill(READ_ALONG_STEP.WORD));
      expect(lit.map((result) => "word" in result && result.word)).toEqual([
        10, 11, 12, 10, 11, 12, 13,
      ]);
      expect(lit.every(({ restarted }) => !restarted)).toBe(true);
      expect(track.wordAt(12520, words, playing(2000))).toMatchObject({
        step: READ_ALONG_STEP.HOLD,
        reason: READ_ALONG_HOLD.JITTER,
        word: 13,
      });
    }
  );

  it("lights the lit word again once forgotten", () => {
    const track = trackOf();
    track.wordAt(1200, ALL_WORDS, playing());
    track.forget();
    expect(track.wordAt(1300, ALL_WORDS, playing())).toMatchObject({
      step: READ_ALONG_STEP.WORD,
      word: 2,
    });
  });

  it("lights each word a late sample crossed, in order, a few frames apart", () => {
    const track = trackOf();
    expect(track.wordAt(600, ALL_WORDS, playing())).toMatchObject({ word: 1 });
    // One sample lands in word 4: words 2 and 3 were recited unseen. Looks
    // inside a walked word's frames, as a report arriving then, keep it lit.
    const step = CROSSED_WORD_MS;
    const lit = [0, 4, step, step + 10, 2 * step].map((now) => {
      const pos = 4100 + now;
      const result = track.wordAt(pos, ALL_WORDS, playing(1000 + now));
      return [result.step === READ_ALONG_STEP.WORD && result.word, track.wakeAfter(pos, 1)];
    });
    expect(lit).toEqual([
      [2, CROSSED_WORD_MS],
      [false, CROSSED_WORD_MS - 4],
      [3, CROSSED_WORD_MS],
      [false, CROSSED_WORD_MS - 10],
      [4, FALLBACK_TICK_MS],
    ]);
  });

  it("lights the due word while the audio stops, and walks on from it", () => {
    const track = trackOf();
    track.wordAt(600, ALL_WORDS, playing());
    expect(track.wordAt(4100, ALL_WORDS, playing(1000))).toMatchObject({ word: 2 });
    expect(track.wordAt(4100, ALL_WORDS, stopped(1010))).toMatchObject({
      step: READ_ALONG_STEP.WORD,
      word: 4,
    });
    expect(track.wordAt(4110, ALL_WORDS, playing(1020))).toMatchObject({
      reason: READ_ALONG_HOLD.SAME,
      word: 4,
    });
  });

  it("holds the lit word over a stopped position behind it", () => {
    const track = trackOf();
    track.wordAt(1700, ALL_WORDS, playing());
    // The last report, from before word 2, while the audio stops.
    expect(track.wordAt(800, ALL_WORDS, stopped(100))).toMatchObject({
      reason: READ_ALONG_HOLD.JITTER,
      word: 2,
    });
  });

  it("lights only the word at the position when it skips crossed words", () => {
    const track = skippingTrack();
    const lit = [600, 4100, 4110].map((pos, i) => track.wordAt(pos, ALL_WORDS, playing(i * 10)));
    expect(lit).toMatchObject([
      { step: READ_ALONG_STEP.WORD, word: 1 },
      { step: READ_ALONG_STEP.WORD, word: 4 },
      { step: READ_ALONG_STEP.HOLD, reason: READ_ALONG_HOLD.SAME },
    ]);
  });

  it.each<[string, boolean, number[]]>([
    ["walks from word 1 when the ayah sounded from its start", true, [1, 2, 3]],
    ["goes straight to the word after a seek", false, [3]],
  ])("%s", (_, fromStart, expected) => {
    const track = trackOf(1, RECITATION, fromStart);
    const lit: number[] = [];
    for (let i = 0; i < 4; i++) {
      const result = track.wordAt(3000, ALL_WORDS, playing(i * CROSSED_WORD_MS));
      if (result.step === READ_ALONG_STEP.WORD) lit.push(result.word);
    }
    expect(lit).toEqual(expected);
  });

  it("walks past a word the caller cannot light, and never past the last", () => {
    const track = trackOf(1, RECITATION, true);
    const words: ReadAlongWords = { last: 3, has: (word) => word !== 2 };
    const steps = [0, 1, 2].map((i) => track.wordAt(4100, words, playing(i * CROSSED_WORD_MS)));
    expect(steps).toMatchObject([
      { step: READ_ALONG_STEP.WORD, word: 1 },
      { step: READ_ALONG_STEP.WORD, word: 3 },
      { step: READ_ALONG_STEP.HOLD, reason: READ_ALONG_HOLD.TAIL, word: 3 },
    ]);
  });

  it("lights the forgotten word again without walking to it", () => {
    const track = trackOf(1, RECITATION, true);
    track.wordAt(600, ALL_WORDS, playing());
    track.forget();
    expect(track.wordAt(3000, ALL_WORDS, playing())).toMatchObject({
      step: READ_ALONG_STEP.WORD,
      word: 3,
    });
  });

  it("marks the verse where loaded timings hold no words, and waits while loading", () => {
    expect(trackOf(7).wordAt(600, ALL_WORDS, playing()).step).toBe(READ_ALONG_STEP.VERSE);
    expect(trackOf(1, UNLOADED).wordAt(600, ALL_WORDS, playing()).step).toBe(
      READ_ALONG_STEP.LOADING
    );
  });
});

describe("createReadAlongTrack positionAt", () => {
  it.each<[string, Partial<ReadAlongProgress>, number, number]>([
    ["reads a report from before the ayah as its start", { positionUpdatedAt: START - 1 }, 0, 0],
    ["runs from the report at 1×", { position: 2 }, 500, 2500],
    ["runs from the report at 1.5×", { position: 2, positionRate: 1.5 }, 500, 2750],
    [
      "stops at a paused report",
      { position: 2, playerState: QURAN_PLAYER_STATE.PAUSED },
      500,
      2000,
    ],
    ["stops at the track's end", { position: 59.9, duration: 60 }, 5000, 60_000],
  ])("%s", (_, over, elapsed, audio) => {
    const progress = report(over);
    const lead = HIGHLIGHT_LEAD_MS * progress.positionRate;
    expect(trackOf().positionAt(progress, START + elapsed)).toBeCloseTo(audio + lead);
  });

  it("keeps the least late report over a later, late one", () => {
    const track = trackOf();
    track.positionAt(report({ position: 1, positionUpdatedAt: START + 1000 }), START + 1000);
    // Sent at 1.5 s of audio, received 300 ms late.
    const pos = track.positionAt(
      report({ position: 1.5, positionUpdatedAt: START + 1800 }),
      START + 2000
    );
    expect(pos).toBeCloseTo(2000 + HIGHLIGHT_LEAD_MS);
  });

  it("follows a seek back of more than two seconds", () => {
    const track = trackOf();
    track.positionAt(report({ position: 10, positionUpdatedAt: START + 1000 }), START + 1000);
    const pos = track.positionAt(
      report({ position: 5, positionUpdatedAt: START + 2000 }),
      START + 2000
    );
    expect(pos).toBeCloseTo(5000 + HIGHLIGHT_LEAD_MS);
  });

  it("keeps a late report's correction across a speed change", () => {
    const track = trackOf();
    track.positionAt(report({ position: 10, positionUpdatedAt: START }), START);
    // Late: the audio was at 11 s when this 10.5 s report arrived.
    track.positionAt(report({ position: 10.5, positionUpdatedAt: START + 1000 }), START + 1000);
    const pos = track.positionAt(
      report({ position: 11.5, positionUpdatedAt: START + 1500, positionRate: 1.5 }),
      START + 2500
    );
    expect(pos).toBeCloseTo(11_500 + 1.5 * (1000 + HIGHLIGHT_LEAD_MS));
  });
});

describe("createReadAlongTrack wakeAfter", () => {
  it.each([
    ["at the next word's start", 600, 1, 1000 - 600 + 8],
    ["sooner at 1.5×", 600, 1.5, 400 / 1.5 + 8],
    ["no sooner than a frame", 999.99, 1, 16],
    ["within a second", 1000, 0.5, 1000],
    ["on the fallback tick past the last word", 4100, 1, FALLBACK_TICK_MS],
  ])("wakes %s", (_, pos, rate, delay) => {
    expect(trackOf().wakeAfter(pos, rate)).toBeCloseTo(delay);
  });

  it("wakes when word 1's lead-in ends", () => {
    const track = trackOf();
    expect(track.wordAt(200, ALL_WORDS, playing())).toMatchObject({
      reason: READ_ALONG_HOLD.LEAD_IN,
    });
    expect(track.wakeAfter(200, 1)).toBeCloseTo(FIRST_WORD_LEAD_IN_MS - 200 + 8);
  });

  it("wakes at word 2's start through the lead-in when it skips crossed words", () => {
    const track = skippingTrack();
    expect(track.wordAt(200, ALL_WORDS, playing())).toMatchObject({
      reason: READ_ALONG_HOLD.LEAD_IN,
    });
    expect(track.wakeAfter(200, 1)).toBeCloseTo(1000 - 200 + 8);
  });
});

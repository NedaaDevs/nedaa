jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));
jest.mock("expo-sqlite/kv-store", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { MEASURED_RECITATION, READ_ALONG_CROSSED, READ_ALONG_STEP } from "@/enums/readAlong";
import { _parseTimings, quranAudioTimings } from "@/services/quran-audio/quranAudioTimings";
import {
  createReadAlongTrack,
  type ReadAlongProgress,
  type ReadAlongWords,
} from "@/services/quran-audio/readAlongTrack";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { answerTimingsFetch, timedRecitation } from "@/test-helpers/quranTimings";
import { QURAN_PLAYER_STATE, type WordSegment } from "@/types/quran-audio";
/* eslint-enable import/first */

// Rows from the published timings (QUL ayah-by-ayah segments), unchanged.
const MINSHAWI_2_2: WordSegment[] = [
  [1, 0, 1240],
  [2, 1480, 2400],
  [3, 2570, 2670],
  [4, 2960, 3520],
  [5, 3650, 3750],
  [6, 5680, 6280],
  [7, 9290, 9330],
];
const MAHER_2_2: WordSegment[] = [
  [1, 0, 520],
  [2, 640, 1280],
  [3, 1370, 1470],
  [4, 1640, 2040],
  [5, 2130, 2230],
  [6, 2920, 3440],
  [7, 5610, 5640],
];
// Gap-free rows: every word ends where the next begins.
const MINSHAWI_17_32: WordSegment[] = [
  [1, 0, 906],
  [2, 906, 1713],
  [3, 1713, 3937],
  [4, 3937, 5097],
  [5, 5097, 5720],
  [6, 5720, 7231],
  [7, 7231, 9374],
  [8, 9374, 10438],
];
const MAHER_68_21: WordSegment[] = [
  [1, 0, 840],
  [2, 840, 2440],
];

// In Minshawi's 2:2 file the voice resumes after the pause before word 6 at
// this audio ms (the energy contour rises from silence there).
const MINSHAWI_2_2_WORD_6_VOICE_MS = 6040;
// A mark this close before the voice reads as on it; later reads as lagging.
const ON_VOICE_MS = 200;
// A walked word shown for less than this reads as a flash, not a step.
const VISIBLE_STEP_MS = 100;

const UNMEASURED = "unmeasured-fixture";
const REJECTED_INDEX = "rejected-index-fixture";
const GAPLESS_ONLY = "gapless-only-fixture";
const ENGINE_WORDS: ReadAlongWords = { last: Number.POSITIVE_INFINITY, has: () => true };
const AUDIO_STEP_MS = 5;

const playingReport = (positionMs: number, at: number): ReadAlongProgress => ({
  position: positionMs / 1000,
  duration: 60,
  positionUpdatedAt: at,
  positionRate: 1,
  playerState: QURAN_PLAYER_STATE.PLAYING,
});

const trackOf = (recitationId: string, surah: number, ayah: number) =>
  createReadAlongTrack({
    recitationId,
    surah,
    ayah,
    startedAt: 0,
    crossed: READ_ALONG_CROSSED.WALK,
    fromStart: true,
  });

// The audio ms at which each word first lights, playing the ayah from its start
// with a fresh report at every look.
const lightTimes = (recitationId: string, segs: WordSegment[]): Map<number, number> => {
  const track = trackOf(recitationId, 2, 2);
  const lit = new Map<number, number>();
  const end = segs[segs.length - 1][2] + 1000;
  for (let audio = 0; audio <= end; audio += AUDIO_STEP_MS) {
    const now = audio + 1;
    const pos = track.positionAt(playingReport(audio, now), now);
    const result = track.wordAt(pos, ENGINE_WORDS, { now, playing: true });
    if (result.step === READ_ALONG_STEP.WORD && !lit.has(result.word)) lit.set(result.word, audio);
  }
  return lit;
};

beforeAll(async () => {
  const loads: [string, Record<string, WordSegment[]>][] = [
    [MEASURED_RECITATION.MINSHAWI_MURATTAL, { "2:2": MINSHAWI_2_2, "17:32": MINSHAWI_17_32 }],
    [MEASURED_RECITATION.MAHER_MURATTAL, { "2:2": MAHER_2_2, "68:21": MAHER_68_21 }],
    [UNMEASURED, { "2:2": MINSHAWI_2_2 }],
  ];
  for (const [id, map] of loads) {
    answerTimingsFetch(map);
    await quranAudioTimings.load(timedRecitation(id));
  }
});

describe("follow-along against the recitation's audio", () => {
  it.each([
    [MEASURED_RECITATION.MINSHAWI_MURATTAL, MINSHAWI_2_2],
    [MEASURED_RECITATION.MAHER_MURATTAL, MAHER_2_2],
  ])("lights no word of %s before its timed start", (id, segs) => {
    const lit = lightTimes(id, segs);
    // The starts as the loader keeps them, after its tail repair.
    for (const [word, start] of _parseTimings({ "2:2": segs })["2:2"]) {
      expect({ word, early: Math.max(start - (lit.get(word) ?? -Infinity), 0) }).toEqual({
        word,
        early: 0,
      });
    }
  });

  it("lights a word after a pause as the reciter's voice resumes", () => {
    const lit = lightTimes(MEASURED_RECITATION.MINSHAWI_MURATTAL, MINSHAWI_2_2);
    const before = MINSHAWI_2_2_WORD_6_VOICE_MS - (lit.get(6) ?? 0);
    expect(before).toBeGreaterThanOrEqual(0);
    expect(before).toBeLessThanOrEqual(ON_VOICE_MS);
  });

  it("lights word 1 at the same audio ms whatever the recitation's timings lead", () => {
    const measured = lightTimes(MEASURED_RECITATION.MINSHAWI_MURATTAL, MINSHAWI_2_2);
    const unmeasured = lightTimes(UNMEASURED, MINSHAWI_2_2);
    expect(measured.get(1)).toBe(unmeasured.get(1));
  });

  it("wakes for word 1 at the same audio ms whatever the recitation's timings lead", () => {
    const wake = (recitationId: string) => {
      const track = trackOf(recitationId, 2, 2);
      const pos = track.positionAt(playingReport(300, 301), 301);
      track.wordAt(pos, ENGINE_WORDS, { now: 301, playing: true });
      return track.wakeAfter(pos, 1);
    };
    expect(wake(MEASURED_RECITATION.MINSHAWI_MURATTAL)).toBe(wake(UNMEASURED));
  });

  it("uses an unmeasured recitation's timings as published", () => {
    const lit = lightTimes(UNMEASURED, MINSHAWI_2_2);
    for (const [word, start] of MINSHAWI_2_2.slice(1)) {
      expect(lit.get(word)).toBeLessThanOrEqual(start);
    }
  });
});

describe("an ayah with gap-free timings", () => {
  it("is left out of the parsed map, beside one with pauses", () => {
    const map = _parseTimings({
      "2:2": MINSHAWI_2_2,
      "17:32": MINSHAWI_17_32,
      "68:21": MAHER_68_21,
    });
    expect(Object.keys(map)).toEqual(["2:2"]);
  });

  it.each([
    [MEASURED_RECITATION.MINSHAWI_MURATTAL, 17, 32],
    [MEASURED_RECITATION.MAHER_MURATTAL, 68, 21],
  ])("marks the verse in %s %i:%i", (id, surah, ayah) => {
    const track = trackOf(id, surah, ayah);
    const now = 2001;
    const pos = track.positionAt(playingReport(2000, now), now);
    expect(track.wordAt(pos, ENGINE_WORDS, { now, playing: true }).step).toBe(
      READ_ALONG_STEP.VERSE
    );
  });

  it("marks the verse when every ayah of the file is gap-free", async () => {
    answerTimingsFetch({ "17:32": MINSHAWI_17_32 });
    expect(await quranAudioTimings.load(timedRecitation(GAPLESS_ONLY))).not.toBeNull();
    const track = trackOf(GAPLESS_ONLY, 17, 32);
    const now = 2001;
    const pos = track.positionAt(playingReport(2000, now), now);
    expect(track.wordAt(pos, ENGINE_WORDS, { now, playing: true }).step).toBe(
      READ_ALONG_STEP.VERSE
    );
  });
});

describe("a catch-up after a late report", () => {
  it("shows each crossed word long enough to be seen", () => {
    const track = trackOf(MEASURED_RECITATION.MINSHAWI_MURATTAL, 2, 2);
    const lit: [number, number][] = [];
    // Looks at the clock the track asks for, as the reader's timer does.
    const runUntil = (report: ReadAlongProgress, from: number, until: number) => {
      let now = from;
      while (now < until) {
        const pos = track.positionAt(report, now);
        const result = track.wordAt(pos, ENGINE_WORDS, { now, playing: true });
        if (result.step === READ_ALONG_STEP.WORD) lit.push([result.word, now]);
        now += track.wakeAfter(pos, report.positionRate);
      }
    };
    // Word 2 is lit; then the JS thread stalls 1.9 s past words 3 and 4.
    runUntil(playingReport(1800, 1000), 1000, 1300);
    expect(lit.at(-1)?.[0]).toBe(2);
    runUntil(playingReport(4000, 3200), 3200, 3800);

    const walked = lit.filter(([word]) => word >= 3 && word <= 5);
    expect(walked.map(([word]) => word)).toEqual([3, 4, 5]);
    const shown = walked.slice(1).map(([, at], i) => at - walked[i][1]);
    for (const ms of shown) expect(ms).toBeGreaterThanOrEqual(VISIBLE_STEP_MS);
  });
});

it("retries timings with no accepted word index", async () => {
  const recitation = timedRecitation(REJECTED_INDEX);
  const ayah = "2:2";
  answerTimingsFetch({ [ayah]: [[0, 0, 100]] });
  expect(await quranAudioTimings.load(recitation)).toBeNull();
  expect(quranAudioTimings.isLoaded(recitation.id)).toBe(false);

  const valid: Record<string, WordSegment[]> = { [ayah]: [[1, 0, 100]] };
  answerTimingsFetch(valid);
  expect(await quranAudioTimings.load(recitation)).toEqual(valid);
});

describe("a pause between reports", () => {
  afterEach(() => {
    if (jest.isMockFunction(Date.now)) jest.mocked(Date.now).mockRestore();
  });

  it("resumes the mark at the word the audio stopped in", () => {
    const store = useQuranAudioStore.getState;
    const clock = jest.spyOn(Date, "now").mockReturnValue(10_000);
    store().setPlayerState(QURAN_PLAYER_STATE.PLAYING);
    store().setProgress(5.5, 60, 10_000, 1);
    // The audio plays on 600 ms past the last report, into word 6, and pauses.
    clock.mockReturnValue(10_600);
    store().setPlayerState(QURAN_PLAYER_STATE.PAUSED);
    expect(store().position).toBeCloseTo(6.1);

    // A resume stamps the stored position with the resume time.
    clock.mockReturnValue(40_000);
    useQuranAudioStore.setState({ positionUpdatedAt: 40_000, syntheticResume: true });
    store().setPlayerState(QURAN_PLAYER_STATE.PLAYING);

    const track = trackOf(MEASURED_RECITATION.MINSHAWI_MURATTAL, 2, 2);
    const pos = track.positionAt(store(), 40_000);
    expect(track.wordAt(pos, ENGINE_WORDS, { now: 40_000, playing: false })).toMatchObject({
      step: READ_ALONG_STEP.WORD,
      word: 6,
    });
  });

  it("takes the first report after a resume over a late stop event's position", () => {
    const store = useQuranAudioStore.getState;
    const clock = jest.spyOn(Date, "now").mockReturnValue(10_000);
    store().setPlayerState(QURAN_PLAYER_STATE.PLAYING);
    store().setProgress(5.5, 60, 10_000, 1);
    // The audio stops 100 ms after the report; the stop event reaches JS at 600 ms.
    clock.mockReturnValue(10_600);
    store().setPlayerState(QURAN_PLAYER_STATE.PAUSED);
    const track = trackOf(MEASURED_RECITATION.MINSHAWI_MURATTAL, 2, 2);
    track.positionAt(store(), 10_600);

    clock.mockReturnValue(40_000);
    useQuranAudioStore.setState({ positionUpdatedAt: 40_000, syntheticResume: true });
    store().setPlayerState(QURAN_PLAYER_STATE.PLAYING);
    track.positionAt(store(), 40_000);

    // The audio resumed at 5.6 s; the first report after the resume says so.
    const report = playingReport(5_850, 40_250);
    const reported = trackOf(MEASURED_RECITATION.MINSHAWI_MURATTAL, 2, 2);
    expect(track.positionAt(report, 40_250)).toBe(reported.positionAt(report, 40_250));
  });
});

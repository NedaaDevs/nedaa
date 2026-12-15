import { REPEAT_EACH, REPEAT_LISTED_TRACKS_MAX, REPEAT_PASSAGE } from "@/constants/QuranRepeat";
import {
  ayahAtOrdinal,
  ayahOrdinal,
  mushafAyahCount,
  ayahAfter,
  ayahBefore,
  nextRound,
  repeatPlan,
  repeatTracks,
  roundOf,
  type RepeatChoice,
} from "@/services/quran-audio/repeatPlan";
import type { AyahRef } from "@/utils/mushafAddress";

// Al-Baqarah has 286 ayahs, Al-Imran 200, An-Nas the last surah, 6.
const AYAHS: Record<number, number> = { 1: 7, 2: 286, 3: 200, 114: 6 };
const ayahsIn = (surah: number) => AYAHS[surah] ?? 0;

const keys = (refs: readonly AyahRef[]) => refs.map(({ surah, ayah }) => `${surah}:${ayah}`);

const choice = (over: Partial<RepeatChoice> = {}): RepeatChoice => ({
  from: { surah: 2, ayah: 255 },
  to: { surah: 2, ayah: 255 },
  each: REPEAT_EACH.ONCE,
  passage: REPEAT_PASSAGE.ONCE,
  ...over,
});

describe("repeatPlan", () => {
  it("plays one ayah once as a one-track round", () => {
    const plan = repeatPlan(choice(), ayahsIn);
    expect(keys(plan.round)).toEqual(["2:255"]);
    expect(plan.rounds).toBe(1);
  });

  it("crosses a surah's end in reading order", () => {
    const plan = repeatPlan(
      choice({ from: { surah: 2, ayah: 285 }, to: { surah: 3, ayah: 2 } }),
      ayahsIn
    );
    expect(keys(plan.round)).toEqual(["2:285", "2:286", "3:1", "3:2"]);
  });

  it("plays each ayah its times before the next, across the surah's end", () => {
    const plan = repeatPlan(
      choice({
        from: { surah: 2, ayah: 286 },
        to: { surah: 3, ayah: 1 },
        each: REPEAT_EACH.THREE,
      }),
      ayahsIn
    );
    expect(keys(plan.round)).toEqual(["2:286", "2:286", "2:286", "3:1", "3:1", "3:1"]);
  });

  it.each([
    [REPEAT_EACH.ONCE, REPEAT_PASSAGE.ONCE, 3, 1],
    [REPEAT_EACH.ONCE, REPEAT_PASSAGE.THREE, 3, 3],
    [REPEAT_EACH.TWICE, REPEAT_PASSAGE.TEN, 6, 10],
    [REPEAT_EACH.THREE, REPEAT_PASSAGE.THREE, 9, 3],
    [REPEAT_EACH.FIVE, REPEAT_PASSAGE.TEN, 15, 10],
    [REPEAT_EACH.FIVE, REPEAT_PASSAGE.UNTIL_STOP, 15, null],
  ])("each %s, passage %s: a round of %s tracks, %s rounds", (each, passage, length, rounds) => {
    const plan = repeatPlan(
      choice({ from: { surah: 2, ayah: 255 }, to: { surah: 2, ayah: 257 }, each, passage }),
      ayahsIn
    );
    expect(plan.round).toHaveLength(length);
    expect(plan.rounds).toBe(rounds);
  });

  it("keeps one round on the queue however many rounds play", () => {
    const tens = repeatPlan(choice({ passage: REPEAT_PASSAGE.TEN }), ayahsIn);
    const once = repeatPlan(choice({ passage: REPEAT_PASSAGE.ONCE }), ayahsIn);
    expect(tens.round).toEqual(once.round);
  });

  it("refuses a range that ends before it starts", () => {
    expect(() =>
      repeatPlan(choice({ from: { surah: 3, ayah: 1 }, to: { surah: 2, ayah: 286 } }), ayahsIn)
    ).toThrow(RangeError);
  });

  it("refuses an ayah the surah does not have", () => {
    expect(() =>
      repeatPlan(choice({ from: { surah: 1, ayah: 8 }, to: { surah: 1, ayah: 8 } }), ayahsIn)
    ).toThrow(RangeError);
  });
});

describe("ayahAfter and ayahBefore", () => {
  it("step across a surah's end and back", () => {
    expect(ayahAfter({ surah: 2, ayah: 286 }, ayahsIn)).toEqual({ surah: 3, ayah: 1 });
    expect(ayahBefore({ surah: 3, ayah: 1 }, ayahsIn)).toEqual({ surah: 2, ayah: 286 });
  });

  it("stop at the Mushaf's ends", () => {
    expect(ayahBefore({ surah: 1, ayah: 1 }, ayahsIn)).toBeNull();
    expect(ayahAfter({ surah: 114, ayah: 6 }, ayahsIn)).toBeNull();
  });
});

describe("nextRound", () => {
  it("counts a wrap from the last track to the first", () => {
    expect(nextRound({ round: 1, from: 5, to: 0, length: 6 })).toBe(2);
  });

  it("counts a one-track round sounding again", () => {
    expect(nextRound({ round: 2, from: 0, to: 0, length: 1 })).toBe(3);
  });

  it("counts any move back, as after a missed report of the first track", () => {
    expect(nextRound({ round: 1, from: 5, to: 1, length: 6 })).toBe(2);
    expect(nextRound({ round: 1, from: 3, to: 0, length: 6 })).toBe(2);
  });

  it("holds the round on a move forward, a doubled report or no track before", () => {
    expect(nextRound({ round: 1, from: 0, to: 1, length: 6 })).toBe(1);
    expect(nextRound({ round: 1, from: 0, to: 0, length: 6 })).toBe(1);
    expect(nextRound({ round: 1, from: null, to: 0, length: 6 })).toBe(1);
  });
});

describe("ayahOrdinal and ayahAtOrdinal", () => {
  it.each([
    [{ surah: 1, ayah: 1 }, 1],
    [{ surah: 1, ayah: 7 }, 7],
    [{ surah: 2, ayah: 1 }, 8],
    [{ surah: 3, ayah: 1 }, 294],
  ])("place %j at %i and back", (ref, ordinal) => {
    expect(ayahOrdinal(ref, ayahsIn)).toBe(ordinal);
    expect(ayahAtOrdinal(ordinal, ayahsIn)).toEqual(ref);
  });

  it("finds no ayah past either end", () => {
    expect(ayahAtOrdinal(0, ayahsIn)).toBeNull();
    expect(ayahAtOrdinal(7 + 286 + 200 + 1, ayahsIn)).toBeNull();
  });

  it("counts the Mushaf's ayahs up to the first surah without any", () => {
    expect(mushafAyahCount(ayahsIn)).toBe(7 + 286 + 200);
  });
});

describe("repeatTracks", () => {
  const one = (ayah: number): AyahRef => ({ surah: 2, ayah });
  const round = [one(1), one(2)];

  it("lists every round of a finite repeat, with no loop", () => {
    expect(repeatTracks({ round, rounds: 3 })).toEqual({
      tracks: [...round, ...round, ...round],
      roundLength: 2,
      loops: false,
    });
  });

  it("lists up to the cap and loops one round past it", () => {
    const at = Array.from({ length: REPEAT_LISTED_TRACKS_MAX / 2 }, (_, i) => one(i + 1));
    expect(repeatTracks({ round: at, rounds: 2 }).loops).toBe(false);
    expect(repeatTracks({ round: [...at, one(99)], rounds: 2 })).toMatchObject({
      tracks: [...at, one(99)],
      loops: true,
    });
  });

  it("loops one round until the listener stops", () => {
    expect(repeatTracks({ round, rounds: null })).toEqual({
      tracks: round,
      roundLength: 2,
      loops: true,
    });
  });

  it("reads a listed track's round from its place", () => {
    expect([0, 1, 2, 5].map((index) => roundOf(index, 2))).toEqual([1, 1, 2, 3]);
  });
});

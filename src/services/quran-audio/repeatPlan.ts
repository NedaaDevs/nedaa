import {
  REPEAT_LISTED_TRACKS_MAX,
  REPEAT_PASSAGE,
  type RepeatEach,
  type RepeatPassage,
} from "@/constants/QuranRepeat";
import type { AyahRef } from "@/utils/mushafAddress";

/** A listener's Repeat choice: the passage and how often it plays. */
export type RepeatChoice = {
  from: AyahRef;
  to: AyahRef;
  each: RepeatEach;
  passage: RepeatPassage;
};

// One round, each ayah its times in a row; rounds null plays until stopped.
export type RepeatQueue = { round: readonly AyahRef[]; rounds: number | null };

/** How many ayahs a surah has; 0 for a number that is not a surah. */
export type AyahsIn = (surah: number) => number;

const exists = ({ surah, ayah }: AyahRef, ayahsIn: AyahsIn) => ayah >= 1 && ayah <= ayahsIn(surah);

/** The ayah after this one in reading order, or null after the last. */
export const ayahAfter = (ref: AyahRef, ayahsIn: AyahsIn): AyahRef | null => {
  if (ref.ayah < ayahsIn(ref.surah)) return { surah: ref.surah, ayah: ref.ayah + 1 };
  const next = { surah: ref.surah + 1, ayah: 1 };
  return exists(next, ayahsIn) ? next : null;
};

/** The ayah before this one in reading order, or null before the first. */
export const ayahBefore = (ref: AyahRef, ayahsIn: AyahsIn): AyahRef | null => {
  if (ref.ayah > 1) return { surah: ref.surah, ayah: ref.ayah - 1 };
  const last = ayahsIn(ref.surah - 1);
  return last > 0 ? { surah: ref.surah - 1, ayah: last } : null;
};

/** Whether `a` comes after `b` in reading order. */
export const isAfter = (a: AyahRef, b: AyahRef): boolean =>
  a.surah > b.surah || (a.surah === b.surah && a.ayah > b.ayah);

/** An ayah's place in the Mushaf, counted from 1 at Al-Fatiha 1. */
export const ayahOrdinal = ({ surah, ayah }: AyahRef, ayahsIn: AyahsIn): number => {
  let before = 0;
  for (let s = 1; s < surah; s++) before += ayahsIn(s);
  return before + ayah;
};

/** The ayahs in the whole Mushaf: every surah up to the first with none. */
export const mushafAyahCount = (ayahsIn: AyahsIn): number => {
  let total = 0;
  for (let surah = 1; ayahsIn(surah) > 0; surah++) total += ayahsIn(surah);
  return total;
};

/** The ayah at a place in the Mushaf, or null past either end. */
export const ayahAtOrdinal = (ordinal: number, ayahsIn: AyahsIn): AyahRef | null => {
  let left = ordinal;
  for (let surah = 1; left >= 1 && ayahsIn(surah) > 0; surah++) {
    if (left <= ayahsIn(surah)) return { surah, ayah: left };
    left -= ayahsIn(surah);
  }
  return null;
};

// One round, each ayah its times in a row, and how many rounds play.
export const repeatPlan = (choice: RepeatChoice, ayahsIn: AyahsIn): RepeatQueue => {
  const { from, to, each, passage } = choice;
  if (!exists(from, ayahsIn) || !exists(to, ayahsIn) || isAfter(from, to)) {
    throw new RangeError(`No passage from ${from.surah}:${from.ayah} to ${to.surah}:${to.ayah}`);
  }
  const round: AyahRef[] = [];
  for (let at: AyahRef | null = from; at; at = ayahAfter(at, ayahsIn)) {
    for (let n = 0; n < each; n++) round.push(at);
    if (at.surah === to.surah && at.ayah === to.ayah) break;
  }
  return { round, rounds: passage === REPEAT_PASSAGE.UNTIL_STOP ? null : passage };
};

/** A Repeat's queue: every round listed in turn, or one round the player loops. */
export type RepeatTracks = { tracks: readonly AyahRef[]; roundLength: number; loops: boolean };

// Listed rounds show their round from the track that sounds, so no loop
// event can miscount them; Until I stop and very long passages loop one round.
export const repeatTracks = ({ round, rounds }: RepeatQueue): RepeatTracks => {
  const listed = rounds !== null && round.length * rounds <= REPEAT_LISTED_TRACKS_MAX;
  return {
    tracks: listed ? Array.from({ length: rounds }, () => round).flat() : round,
    roundLength: round.length,
    loops: !listed,
  };
};

/** The round a listed queue's track belongs to, counted from 1. */
export const roundOf = (index: number, roundLength: number): number =>
  Math.floor(index / roundLength) + 1;

// A move back to an earlier track starts the next round, so a missed report
// of the first track still counts; a one-track round counts sounding again.
export const nextRound = ({
  round,
  from,
  to,
  length,
}: {
  round: number;
  from: number | null;
  to: number;
  length: number;
}): number => {
  if (from === null) return round;
  return to < from || (length === 1 && to === from) ? round + 1 : round;
};

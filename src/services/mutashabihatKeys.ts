import type { AyahRef } from "@/utils/mushafAddress";

// The one call this needs from an open database.
export type ReadDb = { getAllAsync: (sql: string, params: number[]) => Promise<unknown[]> };

const ayahOf = (row: unknown): number[] =>
  typeof row === "object" && row !== null && "ayah" in row && typeof row.ayah === "number"
    ? [row.ayah]
    : [];

// Well under SQLite's smallest bound-variable limit (999).
const AYAHS_PER_QUERY = 500;

// "surah:ayah" keys of the given ayahs that belong to a mutashabihat group.
// Reads only; one query per surah and chunk of its ayahs.
export const mutashabihatKeysOf = async (
  db: ReadDb,
  ayahs: readonly AyahRef[]
): Promise<Set<string>> => {
  const bySurah = new Map<number, number[]>();
  for (const { surah, ayah } of ayahs) bySurah.set(surah, [...(bySurah.get(surah) ?? []), ayah]);
  const keys = new Set<string>();
  for (const [surah, list] of bySurah) {
    for (let at = 0; at < list.length; at += AYAHS_PER_QUERY) {
      const chunk = list.slice(at, at + AYAHS_PER_QUERY);
      const rows = await db.getAllAsync(
        `SELECT DISTINCT ayah FROM mutashabihat_members
          WHERE surah = ? AND ayah IN (${chunk.map(() => "?").join(", ")})`,
        [surah, ...chunk]
      );
      for (const ayah of rows.flatMap(ayahOf)) keys.add(`${surah}:${ayah}`);
    }
  }
  return keys;
};

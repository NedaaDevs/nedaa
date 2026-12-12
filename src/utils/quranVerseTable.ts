import type { QuranVerseEntry } from "@/types/quran";
import { contentVerseRefs } from "@/utils/contentVerseRefs";
import { ayahKey, refAyahs } from "@/utils/quranVerse";

/** What the table needs from the Quran content DB, whatever opens it. */
export type QuranDbReader = {
  ayah: (surah: number, ayah: number) => QuranVerseEntry | undefined;
  opensWithBasmala: ReadonlySet<number>;
};

/** The content DB's queries behind a `QuranDbReader`. */
export const QURAN_DB_SQL = {
  AYAH: "SELECT text, page FROM ayahs WHERE surah_number = ? AND ayah_number = ?",
  BASMALA_SURAHS: "SELECT number FROM surahs WHERE bismillah_pre = 1",
} as const;

// The content DB opens ayah 1 with the basmala; outside Al-Fatiha it is the
// surah's heading, not the ayah, and At-Tawbah has none.
const FATIHA = 1;

/** Each ayah the app quotes outside the reader, in Mushaf order; throws on an
 *  ayah the DB lacks or one whose heading is not Al-Fatiha's basmala. */
export const buildQuranVerseTable = (db: QuranDbReader): Record<string, QuranVerseEntry> => {
  const basmala = db.ayah(FATIHA, 1)?.text.split(" ");
  if (!basmala) throw new Error("1:1 is not in the Quran content DB");
  const ayahs = new Map(
    contentVerseRefs()
      .flatMap(refAyahs)
      .map((at) => [ayahKey(at), at])
  );
  const sorted = [...ayahs.values()].sort((a, b) => a.surah - b.surah || a.ayah - b.ayah);
  return Object.fromEntries(
    sorted.map((at) => {
      const row = db.ayah(at.surah, at.ayah);
      if (!row) throw new Error(`${ayahKey(at)} is not in the Quran content DB`);
      const headed = at.ayah === 1 && at.surah !== FATIHA && db.opensWithBasmala.has(at.surah);
      if (!headed) return [ayahKey(at), { page: row.page, text: row.text }];
      const tokens = row.text.split(" ");
      if (tokens.slice(0, basmala.length).join(" ") !== basmala.join(" ")) {
        throw new Error(`${ayahKey(at)} does not open with the basmala of 1:1`);
      }
      return [ayahKey(at), { page: row.page, text: tokens.slice(basmala.length).join(" ") }];
    })
  );
};

/** The table as one string in key order, for a digest that pins it. */
export const canonicalTable = (table: Readonly<Record<string, QuranVerseEntry>>): string =>
  JSON.stringify(
    Object.keys(table)
      .sort()
      .map((key) => [key, table[key].page, table[key].text])
  );

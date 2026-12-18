import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

import ar from "@/localization/locales/ar.json";
import { ATHKAR_TEXT_VERSES } from "@/constants/AthkarData";
import { HISN_MUSLIM_DB_VERSION } from "@/constants/DB";
import { AYAH_END } from "@/constants/Quran";
import {
  BASMALA,
  BASMALA_TYPED,
  HISN_VERSES,
  isBasmalaBefore,
  spanVerse,
  SURAH_NAME,
} from "@/constants/HisnVerses";
import digest from "@/constants/QuranVerses.digest.json";
import { QURAN_VERSES } from "@/constants/QuranVerses.generated";
import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import { contentVerseRefs } from "@/utils/contentVerseRefs";
import { DHIKR_PART } from "@/constants/AthkarSession";
import { dhikrParts, findVerseSpans } from "@/utils/dhikrParts";
import type { QuranRef } from "@/types/quran";
import { ayahKey, quranSkeleton, refAyahs, verseText, withoutBasmala } from "@/utils/quranVerse";
import { buildQuranVerseTable, canonicalTable, QURAN_DB_SQL } from "@/utils/quranVerseTable";

const HISN_DB = path.join(__dirname, "../../../assets/db/hisn-muslim.db");
// quran.db is a local download, absent in CI; QURAN_DB points at another copy.
const QURAN_DB = process.env.QURAN_DB ?? path.join(__dirname, "../../../local-data/quran.db");

/** Hisn al-Muslim rows by id, those matching `where` only. */
const hisnRows = (where = "1"): Map<number, string> => {
  const db = new DatabaseSync(HISN_DB, { readOnly: true });
  const rows = db.prepare(`SELECT id, arabic_text FROM athkar WHERE ${where}`).all() as {
    id: number;
    arabic_text: string;
  }[];
  db.close();
  return new Map(rows.map((row) => [row.id, row.arabic_text]));
};

/** The rows whose Arabic holds an ornate bracket. */
const bracketedRows = () => hisnRows(`arabic_text LIKE '%${AYAH_END.OPEN}%'`);

const CLOSER_OF: Record<string, string> = {
  "(": ")",
  "[": "]",
  [AYAH_END.OPEN]: AYAH_END.CLOSE,
};

/** Whether every bracket in `text` closes, in order, inside it. */
const bracketsPair = (text: string): boolean => {
  const open: string[] = [];
  for (const char of text) {
    if (CLOSER_OF[char]) open.push(CLOSER_OF[char]);
    else if (Object.values(CLOSER_OF).includes(char) && open.pop() !== char) return false;
  }
  const count = (mark: string) => text.split(mark).length - 1;
  return open.length === 0 && count("((") === count("))");
};

const letters = (text: string): string => text.replace(/[^ء-يٱ-ۓ]/g, "");

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

/** A quote's words as skeletons, a lone waw joined to the word after it, so
 *  a typed quote and its verse must match word by word, not only in letters. */
const quoteWords = (text: string): string[] =>
  text
    .split(/\s+/)
    .map(quranSkeleton)
    .filter(Boolean)
    .reduce<string[]>(
      (words, word) =>
        words.at(-1) === "و" ? [...words.slice(0, -1), `و${word}`] : [...words, word],
      []
    );

/** Whether `typed` quotes the words `ref` names, word by word. */
const expectQuotes = (typed: string, ref: QuranRef) =>
  expect(quoteWords(typed)).toEqual(quoteWords(verseText(ref, QURAN_VERSES)));

/** A built-in dhikr's Arabic, from its group of keys in the Arabic locale. */
const arabicAt = (key: string): string => {
  const cut = key.lastIndexOf(".");
  const group = (ar as Record<string, unknown>)[key.slice(0, cut)] as Record<string, string>;
  return group[key.slice(cut + 1)];
};

describe("the verse table", () => {
  it("holds every ayah the content quotes and nothing else", () => {
    const quoted = new Set(contentVerseRefs().flatMap(refAyahs).map(ayahKey));
    expect(Object.keys(QURAN_VERSES).sort()).toEqual([...quoted].sort());
  });

  it("is the table its committed digest pins, unedited by hand", () => {
    expect(sha256(canonicalTable(QURAN_VERSES))).toBe(digest.table);
  });

  it("leaves the basmala out of a surah's first ayah", () => {
    for (const [key, entry] of Object.entries(QURAN_VERSES)) {
      if (key.endsWith(":1") && key !== "1:1") expect(entry.text).not.toMatch(/^بِسْمِ/);
    }
  });
});

const HAS_QURAN_DB = existsSync(QURAN_DB);

(HAS_QURAN_DB ? describe : describe.skip)(
  HAS_QURAN_DB
    ? `the verse table against ${QURAN_DB}`
    : `the verse table against quran.db: skipped, no file at ${QURAN_DB}; set QURAN_DB to run it`,
  () => {
    it("holds each ayah exactly as the Quran content DB gives it", () => {
      const db = new DatabaseSync(QURAN_DB, { readOnly: true });
      const read = db.prepare(QURAN_DB_SQL.AYAH);
      const headed = db.prepare(QURAN_DB_SQL.BASMALA_SURAHS).all();
      const table = buildQuranVerseTable({
        ayah: (surah, ayah) => read.get(surah, ayah) as { text: string; page: number } | undefined,
        opensWithBasmala: new Set(headed.map((row) => Number(row.number))),
      });
      db.close();
      expect(table).toStrictEqual({ ...QURAN_VERSES });
    });

    it("opens no surah's first ayah but Al-Fatiha's with the basmala once it is dropped", () => {
      const db = new DatabaseSync(QURAN_DB, { readOnly: true });
      const firsts = db
        .prepare("SELECT surah_number AS surah, text FROM ayahs WHERE ayah_number = 1")
        .all() as { surah: number; text: string }[];
      const headed = db.prepare(QURAN_DB_SQL.BASMALA_SURAHS).all();
      db.close();
      const cut = firsts.filter(({ surah, text }) => {
        const rest = withoutBasmala({ surah, ayah: 1 }, text);
        return rest === text.split(" ").slice(4).join(" ") && rest !== "";
      });
      expect(cut.map((row) => row.surah)).toEqual(headed.map((row) => Number(row.number)));
    });

    it("pins the DB the digest was built from", () => {
      expect(sha256(readFileSync(QURAN_DB))).toBe(digest.db);
    });
  }
);

describe("Hisn al-Muslim verses", () => {
  const rows = bracketedRows();

  it("finds bracketed rows to check", () => {
    expect(rows.size).toBeGreaterThan(0);
  });

  it("names every bracketed row and only those", () => {
    expect([...rows.keys()].sort((a, b) => a - b)).toEqual(
      Object.keys(HISN_VERSES)
        .map(Number)
        .sort((a, b) => a - b)
    );
  });

  it.each([...rows.entries()])("row %i lists one entry per bracketed verse", (id, arabic) => {
    expect(HISN_VERSES[id]).toHaveLength(findVerseSpans(arabic).length);
  });

  it.each([...rows.entries()])("row %i quotes the words its references name", (id, arabic) => {
    findVerseSpans(arabic).forEach((span, i) => {
      const entry = HISN_VERSES[id]?.[i];
      expect(entry).toBeDefined();
      const ref = entry === undefined ? null : spanVerse(entry);
      if (ref) expectQuotes(span.inner, ref);
    });
  });
});

describe("Hisn al-Muslim rows cut at their verses", () => {
  const rows = [...hisnRows().entries()].map(([id, arabic]) => {
    const parts = dhikrParts(arabic, HISN_VERSES[id] ?? []);
    const words = parts.flatMap((part) => (part.kind === DHIKR_PART.WORDS ? [part.text] : []));
    return { id, arabic, parts, words };
  });
  const cut = rows.filter((row) => row.parts.some((part) => part.kind === DHIKR_PART.VERSE));

  it("finds rows, some cut and some whole", () => {
    expect(cut.length).toBeGreaterThan(0);
    expect(rows.length).toBeGreaterThan(cut.length);
  });

  it("cuts every row that quotes a verse", () => {
    const quoting = Object.entries(HISN_VERSES)
      .filter(([, spans]) => spans.some((span) => span !== SURAH_NAME))
      .map(([id]) => Number(id));
    expect(cut.map((row) => row.id).sort((a, b) => a - b)).toEqual(quoting.sort((a, b) => a - b));
  });

  it.each(cut.map((row) => [row.id, row] as const))(
    "row %i pairs every bracket left in its words",
    (_, row) => {
      for (const piece of row.words) expect(bracketsPair(piece)).toBe(true);
    }
  );

  it.each(cut.map((row) => [row.id, row] as const))(
    "row %i keeps every letter outside its verses, in order",
    (_, row) => {
      let outside = row.arabic;
      const spans = HISN_VERSES[row.id];
      findVerseSpans(row.arabic)
        .map((span, i) => ({ span, entry: spans[i] }))
        .filter(({ entry }) => entry !== SURAH_NAME)
        .reverse()
        .forEach(({ span, entry }) => {
          // A basmala before the surah draws as a verse too, so it leaves the words.
          const start = isBasmalaBefore(entry)
            ? outside.lastIndexOf(BASMALA_TYPED, span.start)
            : span.start;
          outside = outside.slice(0, start) + outside.slice(span.end);
        });
      expect(letters(row.words.join(""))).toBe(letters(outside));
    }
  );

  it.each(rows.filter((row) => !cut.includes(row)).map((row) => [row.id, row] as const))(
    "row %i, with no verse, draws as written",
    (_, row) => {
      expect(row.words).toEqual([row.arabic]);
    }
  );
});

// Each DB version keyed to the hash of the rows HISN_VERSES pairs by id:
// changed rows pass only as a new entry, so the version must move with them.
const VERSE_ROWS_BY_VERSION: Record<number, string> = {
  1: "662f26234d14ccd53480f38d7897c992b75b956cefe16bf224a286d7db7baacd",
};

describe("the bundled Hisn al-Muslim DB", () => {
  it("bumps its version whenever a row with a verse changes", () => {
    const rows = [...bracketedRows()]
      .sort(([a], [b]) => a - b)
      .map(([id, arabic]) => `${id}\t${arabic}`)
      .join("\n");
    expect(sha256(rows)).toBe(VERSE_ROWS_BY_VERSION[HISN_MUSLIM_DB_VERSION]);
  });
});

describe("the basmala before a surah", () => {
  const ROWS = Object.entries(HISN_VERSES)
    .filter(([, spans]) => spans.some(isBasmalaBefore))
    .map(([id]) => Number(id));

  it("is the basmala of 1:1 exactly, without its number", () => {
    expect(verseText(BASMALA, QURAN_VERSES)).toBe(QURAN_VERSES["1:1"].text);
  });

  it("is the words the rows type for it", () => {
    expect(quoteWords(BASMALA_TYPED)).toEqual(quoteWords(QURAN_VERSES["1:1"].text));
  });

  it("is typed before a surah in some row", () => {
    expect(ROWS.length).toBeGreaterThan(0);
  });

  it.each(ROWS)("row %i draws it before each surah it recites", (id) => {
    const arabic = hisnRows(`id = ${id}`).get(id)!;
    const verses = dhikrParts(arabic, HISN_VERSES[id]).flatMap((part) =>
      part.kind === DHIKR_PART.VERSE ? [part.verse] : []
    );
    expect(verses).toEqual(
      HISN_VERSES[id].flatMap((span) => {
        if (isBasmalaBefore(span)) return [BASMALA, span.verse];
        const verse = spanVerse(span);
        return verse ? [verse] : [];
      })
    );
  });
});

describe("the built-in athkar verses", () => {
  it("has verses to check", () => {
    expect(Object.keys(ATHKAR_TEXT_VERSES).length).toBeGreaterThan(0);
  });

  it.each(Object.entries(ATHKAR_TEXT_VERSES))("%s is the verse it names", (key, ref) => {
    expectQuotes(arabicAt(key), ref);
  });
});

describe("Umrah verses", () => {
  const duas = UMRAH_STAGES.flatMap((stage) => stage.steps).flatMap((step) =>
    step.dua?.verse ? [{ ...step.dua, verse: step.dua.verse }] : []
  );

  it("has verses to check", () => {
    expect(duas.length).toBeGreaterThan(0);
  });

  it.each(duas.map((dua) => [dua.id, dua] as const))("%s is the verse it names", (_, dua) => {
    expectQuotes(dua.arabic, dua.verse);
    expectQuotes(dua.translation.ar, dua.verse);
  });
});

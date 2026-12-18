import type { QuranRef } from "@/types/quran";
import {
  ayahKey,
  isWholeAyahs,
  quoteVerse,
  quranSkeleton,
  refAyahs,
  verseText,
  verseWords,
  withoutBasmala,
} from "@/utils/quranVerse";
import { buildQuranVerseTable, type QuranDbReader } from "@/utils/quranVerseTable";

const TABLE = {
  "2:158": {
    page: 24,
    text: "۞ إِنَّ ٱلصَّفَا وَٱلْمَرْوَةَ مِن شَعَآئِرِ ٱللَّهِ ۖ فَمَنْ حَجَّ",
  },
  "43:13": { page: 490, text: "وَتَقُولُوا۟ سُبْحَـٰنَ ٱلَّذِى" },
  "43:14": { page: 490, text: "وَإِنَّآ إِلَىٰ رَبِّنَا لَمُنقَلِبُونَ" },
};

describe("refAyahs", () => {
  it("lists each ayah a reference covers, in order", () => {
    expect(refAyahs({ surah: 113, from: 1, to: 3 })).toEqual([
      { surah: 113, ayah: 1 },
      { surah: 113, ayah: 2 },
      { surah: 113, ayah: 3 },
    ]);
  });

  it.each<[string, QuranRef]>([
    ["ends before it starts", { surah: 112, from: 4, to: 1 }],
    ["starts before ayah 1", { surah: 112, from: 0, to: 1 }],
    ["names no surah", { surah: 115, from: 1, to: 1 }],
    ["ends at no number", { surah: 112, from: 1, to: NaN }],
    ["ends inside an ayah", { surah: 112, from: 1, to: 3.5 }],
    ["names no ayah", { surah: 112, from: 2, to: 1 }],
    ["runs past the longest surah", { surah: 2, from: 1, to: 287 }],
    ["ends at a huge number", { surah: 112, from: 1, to: 1e9 }],
  ])("throws on a range that %s", (_, ref) => {
    expect(() => refAyahs(ref)).toThrow();
    expect(quoteVerse(ref, TABLE)).toBeNull();
  });
});

describe("isWholeAyahs", () => {
  it("holds whole ayahs only without a word range", () => {
    expect(isWholeAyahs({ surah: 2, from: 255, to: 255 })).toBe(true);
    expect(isWholeAyahs({ surah: 2, from: 158, to: 158, lastWord: 6 })).toBe(false);
    expect(isWholeAyahs({ surah: 2, from: 201, to: 201, firstWord: 4 })).toBe(false);
  });
});

describe("verseWords whole", () => {
  it("counts an ayah whole only when quoted with no word range", () => {
    const all: QuranRef = { surah: 43, from: 14, to: 14, firstWord: 1, lastWord: 4 };
    expect(verseWords(all, TABLE)[0].whole).toBe(false);
    expect(verseWords({ surah: 43, from: 14, to: 14 }, TABLE)[0].whole).toBe(true);
  });
});

describe("verseWords bounds", () => {
  it.each<[string, Partial<QuranRef>]>([
    ["a last word past the ayah's end", { lastWord: 99 }],
    ["a first word before the first", { firstWord: 0 }],
    ["a first word after the last", { firstWord: 5, lastWord: 2 }],
  ])("throws on %s", (_, words) => {
    expect(() => verseWords({ surah: 2, from: 158, to: 158, ...words }, TABLE)).toThrow();
  });

  it("throws on an ayah the table lacks", () => {
    expect(() => verseWords({ surah: 2, from: 255, to: 255 }, TABLE)).toThrow();
  });
});

describe("quoteVerse", () => {
  it("quotes a reference that fits", () => {
    const ref: QuranRef = { surah: 43, from: 13, to: 14, firstWord: 2 };
    expect(quoteVerse(ref, TABLE)).toEqual(verseWords(ref, TABLE));
  });

  it("gives null, never a guess, for one that does not", () => {
    expect(quoteVerse({ surah: 2, from: 158, to: 158, lastWord: 99 }, TABLE)).toBeNull();
    expect(quoteVerse({ surah: 43, from: 14, to: 13 }, TABLE)).toBeNull();
  });
});

describe("buildQuranVerseTable", () => {
  const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";
  const BODY = "قُلْ هُوَ ٱللَّهُ أَحَدٌ";
  /** A content DB whose every ayah reads BODY, with `first` opening each
   *  first ayah of the surahs it lists as headed. */
  const reader = (first: string, headed: number[] = [112, 113, 114]): QuranDbReader => ({
    ayah: (surah, ayah) =>
      surah === 1 && ayah === 1
        ? { page: 1, text: BASMALA }
        : { page: 600, text: ayah === 1 && headed.includes(surah) ? `${first} ${BODY}` : BODY },
    opensWithBasmala: new Set(headed),
  });

  it("drops the basmala heading a surah's first ayah", () => {
    expect(buildQuranVerseTable(reader(BASMALA))["112:1"].text).toBe(BODY);
  });

  it("keeps a first ayah whole in a surah with no heading", () => {
    expect(buildQuranVerseTable(reader(BASMALA, []))["112:1"].text).toBe(BODY);
  });

  it("throws when a headed ayah does not open with the basmala", () => {
    expect(() => buildQuranVerseTable(reader("بِسْمِ ٱللَّهِ"))).toThrow(/basmala/);
  });

  it("throws on an ayah the DB lacks", () => {
    const missing: QuranDbReader = { ...reader(BASMALA), ayah: () => undefined };
    expect(() => buildQuranVerseTable(missing)).toThrow();
  });
});

describe("verseWords", () => {
  it("counts words and keeps pause marks between them", () => {
    const ref: QuranRef = { surah: 2, from: 158, to: 158, firstWord: 1, lastWord: 6 };
    expect(verseWords(ref, TABLE)).toEqual([
      {
        ayah: 158,
        page: 24,
        text: "إِنَّ ٱلصَّفَا وَٱلْمَرْوَةَ مِن شَعَآئِرِ ٱللَّهِ",
        whole: false,
      },
    ]);
  });

  it("keeps a pause mark that sits between two quoted words", () => {
    const ref: QuranRef = { surah: 2, from: 158, to: 158, firstWord: 6, lastWord: 7 };
    expect(verseWords(ref, TABLE)[0].text).toBe("ٱللَّهِ ۖ فَمَنْ");
  });

  it("starts inside the first ayah and runs whole through the last", () => {
    const ref: QuranRef = { surah: 43, from: 13, to: 14, firstWord: 2 };
    expect(verseWords(ref, TABLE)).toEqual([
      { ayah: 13, page: 490, text: "سُبْحَـٰنَ ٱلَّذِى", whole: false },
      { ayah: 14, page: 490, text: "وَإِنَّآ إِلَىٰ رَبِّنَا لَمُنقَلِبُونَ", whole: true },
    ]);
  });

  it("throws for an ayah the table does not hold", () => {
    expect(() => verseWords({ surah: 1, from: 1, to: 1 }, TABLE)).toThrow("1:1");
  });
});

describe("verseText", () => {
  it("joins the quoted words into one plain line", () => {
    expect(verseText({ surah: 43, from: 13, to: 14, firstWord: 3 }, TABLE)).toBe(
      "ٱلَّذِى وَإِنَّآ إِلَىٰ رَبِّنَا لَمُنقَلِبُونَ"
    );
  });
});

describe("ayahKey", () => {
  it("names an ayah by surah and number", () => {
    expect(ayahKey({ surah: 2, ayah: 255 })).toBe("2:255");
  });
});

describe("quranSkeleton", () => {
  it("reads the Mushaf spelling and the common spelling as the same letters", () => {
    expect(quranSkeleton("ٱلسَّمَـٰوَٰتِ وَٱلْأَرْضِ")).toBe(
      quranSkeleton("السَّمَوَاتِ وَالأَرْضِ")
    );
    expect(quranSkeleton("وَلَا يَـُٔودُهُۥ")).toBe(quranSkeleton("وَلاَ يَؤُودُهُ"));
    expect(quranSkeleton("يَـٰٓأَيُّهَا ٱلَّذِينَ ءَامَنُوا۟")).toBe(
      quranSkeleton("يَا أَيُّهَا الَّذِينَ آمَنُواْ")
    );
  });

  it("tells different words apart", () => {
    expect(quranSkeleton("رَبَّنَا")).not.toBe(quranSkeleton("رَبِّكُمْ"));
  });
});

describe("withoutBasmala", () => {
  const BODY = "وَٱلتِّينِ وَٱلزَّيْتُونِ";
  const first = (surah: number, text: string) => withoutBasmala({ surah, ayah: 1 }, text);

  it.each(["بِسْمِ", "بِّسْمِ"])("drops an opening basmala that starts %s", (word) => {
    expect(first(95, `${word} ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ ${BODY}`)).toBe(BODY);
  });

  it("keeps Al-Fatiha's basmala, which is its first ayah", () => {
    const basmala = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";
    expect(first(1, basmala)).toBe(basmala);
  });

  it("keeps a first ayah that opens with other words", () => {
    const text = "بَرَآءَةٌ مِّنَ ٱللَّهِ وَرَسُولِهِۦٓ إِلَى ٱلَّذِينَ";
    expect(first(9, text)).toBe(text);
  });

  it("keeps a later ayah whole", () => {
    const text = `بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ ${BODY}`;
    expect(withoutBasmala({ surah: 27, ayah: 30 }, text)).toBe(text);
  });
});

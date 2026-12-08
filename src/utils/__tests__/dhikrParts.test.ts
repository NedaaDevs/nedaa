import { ATHKAR_TEXT_VERSES } from "@/constants/AthkarData";
import { DHIKR_PART, DHIKR_TEXT } from "@/constants/AthkarSession";
import { BASMALA, basmalaBefore, HISN_VERSES, SURAH_NAME } from "@/constants/HisnVerses";
import type { QuranRef } from "@/types/quran";
import { keyText } from "@/utils/athkarText";
import { arabicParts, dhikrParts, findVerseSpans, hisnText } from "@/utils/dhikrParts";

const KURSI: QuranRef = { surah: 2, from: 255, to: 255 };
const SAFA: QuranRef = { surah: 2, from: 158, to: 158, lastWord: 6 };

describe("findVerseSpans", () => {
  it("finds each verse between the ornate brackets", () => {
    expect(findVerseSpans("أ ﴿ب﴾ ج ﴿د﴾").map((s) => s.inner)).toEqual(["ب", "د"]);
  });

  it("closes an unclosed verse where the quoted saying closes", () => {
    const text = "((سجد وجهي، ﴿فتبارك الله أحسن الخالقين)).";
    const [span] = findVerseSpans(text);
    expect(span.inner).toBe("فتبارك الله أحسن الخالقين");
    expect(text.slice(span.end)).toBe(")).");
  });

  it("closes an unclosed verse at the end of the text", () => {
    expect(findVerseSpans("قال: ﴿الله أحد").map((s) => s.inner)).toEqual(["الله أحد"]);
  });
});

describe("dhikrParts", () => {
  it("draws a verse on its own and keeps the words around it", () => {
    expect(dhikrParts("﴿الله لا إله إلا هو﴾ عَقِبَ كلِّ صَلاَةٍ.", [KURSI])).toEqual([
      { kind: DHIKR_PART.VERSE, verse: KURSI, typed: "الله لا إله إلا هو" },
      { kind: DHIKR_PART.WORDS, text: "عَقِبَ كلِّ صَلاَةٍ." },
    ]);
  });

  it("drops a piece left with no letters", () => {
    expect(dhikrParts("قال تعالى: ﴿إن الصفا والمروة﴾ .", [SAFA])).toEqual([
      { kind: DHIKR_PART.WORDS, text: "قال تعالى:" },
      { kind: DHIKR_PART.VERSE, verse: SAFA, typed: "إن الصفا والمروة" },
    ]);
  });

  it("drops the saying's opening marks when its closing marks fall away", () => {
    expect(dhikrParts("((سجد وجهي، ﴿فتبارك الله)).", [SAFA])).toEqual([
      { kind: DHIKR_PART.WORDS, text: "سجد وجهي،" },
      { kind: DHIKR_PART.VERSE, verse: SAFA, typed: "فتبارك الله" },
    ]);
  });

  it("drops the closing marks whose saying opened before the verse", () => {
    const text = "قرأ: ﴿إن الصفا﴾ أبدأ بما بدأ الله به)) فبدأ ((لا إله إلا الله)) وفيه: ((ففعل)).";
    expect(dhikrParts(text, [SAFA])).toEqual([
      { kind: DHIKR_PART.WORDS, text: "قرأ:" },
      { kind: DHIKR_PART.VERSE, verse: SAFA, typed: "إن الصفا" },
      {
        kind: DHIKR_PART.WORDS,
        text: "أبدأ بما بدأ الله به فبدأ ((لا إله إلا الله)) وفيه: ((ففعل)).",
      },
    ]);
  });

  it("drops single brackets split across a verse", () => {
    const text = "(بسم الله ﴿قل هو الله أحد﴾.) (بسم الله ﴿قل أعوذ﴾)";
    expect(dhikrParts(text, [KURSI, SAFA])).toEqual([
      { kind: DHIKR_PART.WORDS, text: "بسم الله" },
      { kind: DHIKR_PART.VERSE, verse: KURSI, typed: "قل هو الله أحد" },
      { kind: DHIKR_PART.WORDS, text: "بسم الله" },
      { kind: DHIKR_PART.VERSE, verse: SAFA, typed: "قل أعوذ" },
    ]);
  });

  it("keeps brackets that pair inside one piece", () => {
    const text = "﴿الله﴾ سبحان الله (ثلاثاً وثلاثين))).";
    expect(dhikrParts(text, [KURSI])[1]).toEqual({
      kind: DHIKR_PART.WORDS,
      text: "سبحان الله (ثلاثاً وثلاثين).",
    });
  });

  it("keeps a surah's name inside the words", () => {
    const text = "((يَقْرَأُ ﴿الم﴾ تَنْزِيلَ السَّجْدَة))";
    expect(dhikrParts(text, [SURAH_NAME])).toEqual([{ kind: DHIKR_PART.WORDS, text }]);
  });

  it("draws the words as written when the brackets and references disagree", () => {
    const text = "﴿أ﴾ ﴿ب﴾";
    expect(dhikrParts(text, [KURSI])).toEqual([{ kind: DHIKR_PART.WORDS, text }]);
  });

  it("draws a typed basmala before a surah as the basmala of 1:1", () => {
    const text = "قال: (بسم الله الرحمن الرحيم ﴿قل هو الله أحد﴾.) ثلاثا";
    expect(dhikrParts(text, [basmalaBefore(KURSI)])).toEqual([
      { kind: DHIKR_PART.WORDS, text: "قال:" },
      { kind: DHIKR_PART.VERSE, verse: BASMALA, typed: "بسم الله الرحمن الرحيم" },
      { kind: DHIKR_PART.VERSE, verse: KURSI, typed: "قل هو الله أحد" },
      { kind: DHIKR_PART.WORDS, text: "ثلاثا" },
    ]);
  });

  it("draws the words as written when no basmala precedes a surah that lists one", () => {
    const text = "قال: ﴿قل هو الله أحد﴾ ثلاثا";
    expect(dhikrParts(text, [basmalaBefore(KURSI)])).toEqual([{ kind: DHIKR_PART.WORDS, text }]);
  });

  it("draws the words as written when no reference is listed", () => {
    expect(dhikrParts("سبحان الله", [])).toEqual([{ kind: DHIKR_PART.WORDS, text: "سبحان الله" }]);
  });
});

describe("hisnText", () => {
  it("carries the verses its row quotes", () => {
    const row = { id: 71, arabicText: "﴿الله﴾", translation: "Allah" };
    expect(hisnText(row)).toEqual({
      kind: DHIKR_TEXT.RAW,
      arabic: "﴿الله﴾",
      translation: "Allah",
      verses: HISN_VERSES[71],
    });
  });

  it("carries none for a row that quotes none", () => {
    const text = hisnText({ id: 1, arabicText: "سبحان الله", translation: "" });
    expect(text.kind === DHIKR_TEXT.RAW && text.verses).toBeUndefined();
  });
});

describe("arabicParts", () => {
  it("draws a built-in verse whole, its locale words kept as the fallback", () => {
    const words = "اللّهُ لاَ إِلَـهَ ﴿٢٥٥﴾";
    expect(arabicParts(keyText("athkar.items.ayatAlKursi"), words)).toEqual([
      {
        kind: DHIKR_PART.VERSE,
        verse: ATHKAR_TEXT_VERSES["athkar.items.ayatAlKursi"],
        typed: words,
      },
    ]);
  });

  it("draws other built-in words as written", () => {
    expect(arabicParts(keyText("athkar.items.tasbih"), "سبحان الله")).toEqual([
      { kind: DHIKR_PART.WORDS, text: "سبحان الله" },
    ]);
  });

  it("cuts a Hisn al-Muslim row at its verses", () => {
    const text = hisnText({ id: 71, arabicText: "﴿الله لا إله﴾ عقب كل صلاة", translation: "" });
    expect(arabicParts(text, text.kind === DHIKR_TEXT.RAW ? text.arabic : "")).toEqual([
      { kind: DHIKR_PART.VERSE, verse: KURSI, typed: "الله لا إله" },
      { kind: DHIKR_PART.WORDS, text: "عقب كل صلاة" },
    ]);
  });

  it("leaves words a person typed as written, brackets and all", () => {
    const typed = { kind: DHIKR_TEXT.RAW, arabic: "﴿الله﴾", translation: null } as const;
    expect(arabicParts(typed, "﴿الله﴾")).toEqual([{ kind: DHIKR_PART.WORDS, text: "﴿الله﴾" }]);
  });
});

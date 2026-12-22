import {
  FLOW_TYPE,
  SCRIM_CAP,
  SHARE_CANVAS,
  SHARE_CONTRAST,
  SHARE_INK,
  SHARE_LOOKS,
  SHARE_LOOK_ORDER,
  SHARE_SIZES,
} from "@/constants/ShareCard";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { QuranTheme, ShareLook, ShareLookFamily, ShareSize } from "@/enums/quran";
import { contrast, mix } from "@/utils/colourContrast";
import {
  cardInk,
  shareRunParams,
  defaultShareLook,
  fitFlowingText,
  paintSamples,
  quietInk,
  shareCounter,
  shareReferenceParams,
  solveInk,
  verseWithMarker,
  wordsOf,
  wrapWords,
} from "@/utils/shareCard";
import { SHARE_VERSES } from "./fixtures/shareVerses";

const VERSES = Object.entries(SHARE_VERSES).map(([name, v]) => ({
  name,
  text: verseWithMarker(v.text, v.ayah),
}));

const blockHeight = (lines: number, fontSize: number) => lines * fontSize * FLOW_TYPE.lineHeight;

describe("output sizes", () => {
  it("names the design's three pixel sizes", () => {
    expect(SHARE_SIZES.map((s) => [SHARE_CANVAS[s].w, SHARE_CANVAS[s].h])).toEqual([
      [1080, 1080],
      [1080, 1920],
      [1920, 1080],
    ]);
  });

  it.each(SHARE_SIZES)("keeps the %s verse box and foot inside the image", (size) => {
    const { w, h, box, foot } = SHARE_CANVAS[size];
    expect(box.x).toBeGreaterThan(0);
    expect(box.x * 2 + box.w).toBe(w);
    expect(box.y + box.h).toBeLessThan(h - foot.bottom - foot.fontSize);
  });

  it("keeps the Story's top 250 and bottom 260 clear of the verse", () => {
    const { box, h } = SHARE_CANVAS[ShareSize.STORY];
    expect(box.y).toBeGreaterThanOrEqual(250);
    expect(h - (box.y + box.h)).toBeGreaterThanOrEqual(260);
  });
});

describe("wrapWords", () => {
  it("never loses or repeats a word", () => {
    const words = wordsOf(SHARE_VERSES.debt.text);
    const lines = wrapWords(words, 40, 888);
    expect(lines.flat()).toEqual(words);
  });

  it("puts more words on a line at a smaller size", () => {
    const words = wordsOf(SHARE_VERSES.kursi.text);
    expect(wrapWords(words, 40, 888).length).toBeLessThan(wrapWords(words, 74, 888).length);
  });

  it("gives a word wider than the line a line of its own", () => {
    expect(wrapWords(["ٱلسَّمَـٰوَٰتِ", "وَ"], 74, 10)).toEqual([["ٱلسَّمَـٰوَٰتِ"], ["وَ"]]);
  });
});

describe("fitFlowingText", () => {
  it("sets a short ayah at the largest size on one card", () => {
    const fit = fitFlowingText(VERSES[0].text, SHARE_CANVAS[ShareSize.SQUARE].box);
    expect(fit.fontSize).toBe(FLOW_TYPE.max);
    expect(fit.cards).toHaveLength(1);
  });

  it("shrinks 2:255 between the largest size and the floor, on one Square card", () => {
    const fit = fitFlowingText(VERSES[1].text, SHARE_CANVAS[ShareSize.SQUARE].box);
    expect(fit.fontSize).toBeLessThan(FLOW_TYPE.max);
    expect(fit.fontSize).toBeGreaterThanOrEqual(FLOW_TYPE.floor);
    expect(fit.cards).toHaveLength(1);
  });

  it("splits 2:282 into balanced Square cards at the floor", () => {
    const fit = fitFlowingText(VERSES[2].text, SHARE_CANVAS[ShareSize.SQUARE].box);
    expect(fit.fontSize).toBe(FLOW_TYPE.floor);
    expect(fit.cards.length).toBeGreaterThan(1);
    const lines = fit.cards.map((c) => c.lines);
    expect(Math.max(...lines) - Math.min(...lines)).toBeLessThanOrEqual(1);
  });

  it("needs fewer Story cards than Square cards for 2:282", () => {
    const square = fitFlowingText(VERSES[2].text, SHARE_CANVAS[ShareSize.SQUARE].box);
    const story = fitFlowingText(VERSES[2].text, SHARE_CANVAS[ShareSize.STORY].box);
    expect(story.cards.length).toBeLessThan(square.cards.length);
  });

  it.each(SHARE_SIZES.flatMap((size) => VERSES.map((v) => [size, v.name, v.text] as const)))(
    "fits every card of the %s %s ayah in its box, words whole and in order",
    (size, _name, text) => {
      const { box } = SHARE_CANVAS[size];
      const fit = fitFlowingText(text, box);
      for (const card of fit.cards) {
        expect(blockHeight(card.lines, fit.fontSize)).toBeLessThanOrEqual(box.h);
      }
      expect(fit.cards.flatMap((c) => wordsOf(c.text))).toEqual(wordsOf(text));
    }
  );

  it("steps the size by the design's step", () => {
    const fit = fitFlowingText(VERSES[1].text, SHARE_CANVAS[ShareSize.SQUARE].box);
    expect((FLOW_TYPE.max - fit.fontSize) % FLOW_TYPE.step).toBe(0);
  });
});

describe("verseWithMarker", () => {
  it("closes the ayah with its number in Arabic digits", () => {
    expect(verseWithMarker("قُلْ هُوَ ٱللَّهُ أَحَدٌ", 1)).toBe("قُلْ هُوَ ٱللَّهُ أَحَدٌ ١");
    expect(verseWithMarker("x", 255).endsWith(" ٢٥٥")).toBe(true);
  });
});

describe("paintSamples", () => {
  const dawn = SHARE_LOOKS[ShareLook.DAWN].paint;

  it("reads a solid background as its one colour", () => {
    expect(paintSamples({ kind: "solid", color: "#0F4C5C" }, 0, 1)).toEqual(["#0F4C5C"]);
  });

  it("reads a vertical gradient only across the band asked for", () => {
    const top = paintSamples(dawn, 0, 0.1);
    const bottom = paintSamples(dawn, 0.9, 1);
    expect(top).toContain("#9ABDEB");
    expect(top).not.toContain("#FDD4BE");
    expect(bottom).toContain("#FDD4BE");
  });
});

describe("solveInk", () => {
  it("takes the paired ink when one is given", () => {
    expect(solveInk(["#0F4C5C"], { ink: "#F4EBDD", target: 7 }).ink).toBe("#F4EBDD");
  });

  it("takes white on a dark ground and the dark ink on a light one", () => {
    expect(solveInk(["#14171C"], { target: 7 }).ink).toBe(SHARE_INK.light);
    expect(solveInk(["#FDD4BE"], { target: 7 }).ink).toBe(SHARE_INK.dark);
  });

  it("lays the lightest scrim that lifts a mid grey to the target", () => {
    const solved = solveInk(["#7A7F86"], { target: 7 });
    expect(solved.scrim).not.toBeNull();
    const { color, alpha } = solved.scrim!;
    const ratioAt = (a: number) => contrast(solved.ink, mix("#7A7F86", color, a));
    expect(ratioAt(alpha)).toBeGreaterThanOrEqual(7);
    expect(ratioAt(alpha - 0.01)).toBeLessThan(7);
    expect(alpha).toBeLessThanOrEqual(SCRIM_CAP);
  });

  it("needs no scrim where the ink already reads", () => {
    expect(solveInk(["#25305C"], { ink: "#F1ECE2", target: 7 }).scrim).toBeNull();
  });
});

describe("cardInk", () => {
  const cases = SHARE_LOOK_ORDER.flatMap((look) =>
    SHARE_SIZES.flatMap((size) => VERSES.map((v) => [look, size, v.name, v.text] as const))
  );

  it.each(cases)(
    "%s %s %s: the verse reads at 7:1, the reference at 4.5:1",
    (look, size, _n, text) => {
      const canvas = SHARE_CANVAS[size];
      const fit = fitFlowingText(text, canvas.box);
      const ink = cardInk(look, canvas, fit.fontSize, fit.cards[0].lines);
      expect(ink.verseRatio).toBeGreaterThanOrEqual(SHARE_CONTRAST.verse);
      expect(ink.referenceRatio).toBeGreaterThanOrEqual(SHARE_CONTRAST.reference);
    }
  );

  it.each(
    SHARE_LOOK_ORDER.filter((look) => SHARE_LOOKS[look].ink === undefined).flatMap((look) =>
      VERSES.map((v) => [look, v.name, v.text] as const)
    )
  )("%s %s: the measured ink beats the other ink", (look, _n, text) => {
    const canvas = SHARE_CANVAS[ShareSize.SQUARE];
    const fit = fitFlowingText(text, canvas.box);
    const ink = cardInk(look, canvas, fit.fontSize, fit.cards[0].lines);
    const other = ink.verse === SHARE_INK.light ? SHARE_INK.dark : SHARE_INK.light;
    const samples = ink.samples;
    const worst = (c: string) => Math.min(...samples.map((s) => contrast(c, s)));
    expect(worst(ink.verse)).toBeGreaterThanOrEqual(worst(other));
  });

  it("writes white on the night sky and dark ink on dawn", () => {
    const canvas = SHARE_CANVAS[ShareSize.SQUARE];
    expect(cardInk(ShareLook.NIGHT, canvas, 74, 1).verse).toBe(SHARE_INK.light);
    expect(cardInk(ShareLook.DAWN, canvas, 74, 1).verse).toBe(SHARE_INK.dark);
  });

  it("samples a taller band for a longer ayah", () => {
    const canvas = SHARE_CANVAS[ShareSize.STORY];
    const short = cardInk(ShareLook.SUNSET, canvas, 74, 1).samples;
    const long = cardInk(ShareLook.SUNSET, canvas, 40, 17).samples;
    expect(new Set(long).size).toBeGreaterThan(new Set(short).size);
  });

  it("keeps the colour family's paired ink with no scrim", () => {
    const canvas = SHARE_CANVAS[ShareSize.SQUARE];
    for (const look of SHARE_LOOK_ORDER) {
      const spec = SHARE_LOOKS[look];
      if (spec.family !== ShareLookFamily.COLOUR) continue;
      const ink = cardInk(look, canvas, 40, 10);
      expect(ink.verse).toBe(spec.ink);
      expect(ink.scrim).toBeNull();
    }
  });
});

describe("quietInk", () => {
  const papers = Object.values(QuranTheme);

  it.each(papers)("%s: the brand line reads at 4.5:1 on its paper", (theme) => {
    const c = QURAN_THEME_COLORS[theme];
    const ink = c.textTint ?? c.headerColor;
    const quiet = quietInk(c.pageNumberColor, ink, c.innerBackground);
    expect(contrast(quiet, c.innerBackground)).toBeGreaterThanOrEqual(SHARE_CONTRAST.reference);
    // Still quieter than the verse's own ink.
    expect(contrast(quiet, c.innerBackground)).toBeLessThan(contrast(ink, c.innerBackground));
  });

  it("keeps a quiet colour that already reads", () => {
    expect(quietInk("#93A7BA", "#DEDFE1", "#14171C")).toBe("#93A7BA");
  });

  it("moves no further toward the ink than it must", () => {
    const quiet = quietInk("#9A9A9A", "#1A1A1A", "#FFFFFF");
    const lighter = mix(quiet, "#9A9A9A", 0.2);
    expect(contrast(lighter, "#FFFFFF")).toBeLessThan(SHARE_CONTRAST.reference);
  });
});

describe("defaultShareLook", () => {
  it.each([
    [QuranTheme.SEPIA, ShareLook.CREAM],
    [QuranTheme.NEDAA_LIGHT, ShareLook.CREAM],
    [QuranTheme.LIGHT, ShareLook.WHITE],
    [QuranTheme.DARK, ShareLook.NIGHT_PAPER],
    [QuranTheme.NEDAA_DARK, ShareLook.NIGHT_PAPER],
  ])("opens %s readers on %s", (theme, look) => {
    expect(defaultShareLook(theme)).toBe(look);
  });
});

describe("shareReferenceParams", () => {
  it("gives Latin readers the surah and ayah numbers in Western digits", () => {
    expect(
      shareReferenceParams({ surahName: "Al-Baqarah", surah: 2, ayah: 255, arabicScript: false })
    ).toEqual({ surah: "Al-Baqarah", number: "2", ayah: "255" });
  });

  it("gives Arabic-script readers the ayah in Arabic digits, as the Mushaf prints it", () => {
    expect(
      shareReferenceParams({ surahName: "البقرة", surah: 2, ayah: 255, arabicScript: true })
    ).toEqual({ surah: "البقرة", number: "٢", ayah: "٢٥٥" });
  });
});

describe("shareCounter", () => {
  it("prints the card's place in its digits", () => {
    expect(shareCounter(0, 2, false)).toBe("1/2");
  });

  it("keeps the card's own number first where the text runs from the right", () => {
    // The mark stops the bidi algorithm from joining the digits into one left-to-right number.
    expect(shareCounter(1, 3, true)).toBe("٢\u200F/٣");
  });
});

describe("shareRunParams", () => {
  const run = { surahName: "S", surah: 2, from: 255, to: 257 };

  it("counts the ayahs and names both ends", () => {
    expect(shareRunParams({ ...run, arabicScript: false })).toEqual({
      surah: "S",
      number: "2",
      from: "255",
      to: "257",
      count: 3,
    });
  });

  it("writes the Mushaf's digits for Arabic script", () => {
    expect(shareRunParams({ ...run, arabicScript: true })).toMatchObject({
      number: "٢",
      from: "٢٥٥",
      to: "٢٥٧",
    });
  });
});

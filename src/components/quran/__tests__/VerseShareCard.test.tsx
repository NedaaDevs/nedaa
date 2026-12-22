import { StyleSheet, processColor } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { VERSE_SHARE_PART } from "@/components/quran/ShareCardFrame";
import { VerseShareCard } from "@/components/quran/VerseShareCard";
import { FLOW_TYPE, SHARE_CANVAS, SHARE_INK } from "@/constants/ShareCard";
import { ShareLook, ShareSize } from "@/enums/quran";

const base = {
  look: ShareLook.CREAM,
  size: ShareSize.SQUARE,
  brand: true,
  text: "فَبِأَىِّ ءَالَآءِ رَبِّكُمَا تُكَذِّبَانِ ١٣",
  fontSize: 74,
  lines: 1,
  reference: "Ar-Rahman 55:13",
  tagline: "Shared with Nedaa",
  counter: null,
  arabicScript: false,
  width: 360,
};

const HIDDEN = { includeHiddenElements: true } as const;
const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id, HIDDEN).props.style);
const verseSize = () =>
  styleOf(VERSE_SHARE_PART.VERSE).fontSize / (base.width / SHARE_CANVAS[ShareSize.SQUARE].w);

// Six lines at 74 run past the Square box, which holds five.
const overflow = () =>
  act(() => {
    fireEvent(screen.getByTestId(VERSE_SHARE_PART.VERSE), "textLayout", {
      nativeEvent: { lines: Array.from({ length: 6 }, () => ({})) },
    });
  });

describe("VerseShareCard", () => {
  it("prints the mark and the brand line beside the reference", async () => {
    await render(<VerseShareCard {...base} />);
    expect(screen.getByTestId(VERSE_SHARE_PART.MARK, HIDDEN)).toBeTruthy();
    expect(screen.getByText(base.tagline, HIDDEN)).toBeTruthy();
    expect(screen.getByText(base.reference)).toBeTruthy();
  });

  it("keeps only the reference when the brand line is off", async () => {
    await render(<VerseShareCard {...base} brand={false} />);
    expect(screen.queryByTestId(VERSE_SHARE_PART.BRAND, HIDDEN)).toBeNull();
    expect(screen.queryByText(base.tagline, HIDDEN)).toBeNull();
    expect(screen.getByText(base.reference)).toBeTruthy();
  });

  it("leaves the brand line out of what the screen reader hears", async () => {
    await render(<VerseShareCard {...base} />);
    expect(screen.queryByTestId(VERSE_SHARE_PART.BRAND)).toBeNull();
    expect(screen.queryByText(base.tagline)).toBeNull();
  });

  it("draws the brand line in the reference's ink, quieter than it", async () => {
    await render(<VerseShareCard {...base} look={ShareLook.NIGHT} />);
    const reference = styleOf(VERSE_SHARE_PART.REFERENCE);
    const tagline = styleOf(VERSE_SHARE_PART.TAGLINE);
    expect(tagline.color).toBe(reference.color);
    expect(tagline.fontSize).toBeLessThan(reference.fontSize);
    // Full strength: the reference ink is only measured to read at 4.5:1.
    expect(tagline.opacity ?? 1).toBe(1);
    expect(tagline.fontFamily).not.toBe(styleOf(VERSE_SHARE_PART.VERSE).fontFamily);
    expect(screen.getByTestId(VERSE_SHARE_PART.MARK, HIDDEN).props.fill).toMatchObject({
      payload: processColor(reference.color),
    });
  });

  it("gives way to the reference: one line, the reference never shrinks", async () => {
    await render(<VerseShareCard {...base} reference="Al-Mumtahanah 60:13" />);
    expect(screen.getByTestId(VERSE_SHARE_PART.TAGLINE, HIDDEN).props.numberOfLines).toBe(1);
    expect(styleOf(VERSE_SHARE_PART.REFERENCE).flexShrink).toBe(0);
  });

  it.each(Object.values(ShareSize))("keeps the %s foot below the verse box", (size) => {
    const { h, box, foot } = SHARE_CANVAS[size];
    expect(h - foot.bottom - foot.logo).toBeGreaterThanOrEqual(box.y + box.h);
  });

  it("counts the card only when the verse fills several", async () => {
    await render(<VerseShareCard {...base} />);
    expect(screen.queryByTestId(VERSE_SHARE_PART.COUNTER)).toBeNull();
    await render(<VerseShareCard {...base} counter="1/2" />);
    expect(screen.getByText("1/2")).toBeTruthy();
  });

  it("scales every image pixel to the card's width", async () => {
    await render(<VerseShareCard {...base} size={ShareSize.STORY} width={270} />);
    const u = 270 / SHARE_CANVAS[ShareSize.STORY].w;
    expect(styleOf(VERSE_SHARE_PART.VERSE).fontSize).toBeCloseTo(74 * u);
  });

  it("writes the measured ink: white on the night sky, dark on dawn", async () => {
    await render(<VerseShareCard {...base} look={ShareLook.NIGHT} />);
    expect(styleOf(VERSE_SHARE_PART.VERSE).color).toBe(SHARE_INK.light);
    await render(<VerseShareCard {...base} look={ShareLook.DAWN} />);
    expect(styleOf(VERSE_SHARE_PART.VERSE).color).toBe(SHARE_INK.dark);
  });

  it("lays no scrim where the ink already reads", async () => {
    await render(<VerseShareCard {...base} look={ShareLook.SUNSET} />);
    expect(screen.queryByTestId(VERSE_SHARE_PART.SCRIM)).toBeNull();
  });

  it("steps the verse down when the drawn lines run past the box", async () => {
    await render(<VerseShareCard {...base} />);
    await overflow();
    expect(verseSize()).toBeCloseTo(base.fontSize - FLOW_TYPE.step);
  });

  it("starts a new text or size from its fitted size", async () => {
    const { rerender } = await render(<VerseShareCard {...base} />);
    await overflow();
    await rerender(<VerseShareCard {...base} text="قُلْ هُوَ ٱللَّهُ أَحَدٌ ١" />);
    expect(verseSize()).toBeCloseTo(base.fontSize);
    await overflow();
    await rerender(<VerseShareCard {...base} text="قُلْ هُوَ ٱللَّهُ أَحَدٌ ١" fontSize={60} />);
    expect(verseSize()).toBeCloseTo(60);
  });
});

import { StyleSheet } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { VERSE_SHARE_PART, VerseShareCard } from "@/components/quran/VerseShareCard";
import { FLOW_TYPE, SHARE_CANVAS, SHARE_INK } from "@/constants/ShareCard";
import { ShareLook, ShareMark, ShareSize, type ShareMarkType } from "@/enums/quran";

const base = {
  look: ShareLook.CREAM,
  size: ShareSize.SQUARE,
  mark: ShareMark.LOGO as ShareMarkType,
  text: "فَبِأَىِّ ءَالَآءِ رَبِّكُمَا تُكَذِّبَانِ ١٣",
  fontSize: 74,
  lines: 1,
  reference: "Ar-Rahman 55:13",
  tagline: "Shared with Nedaa",
  counter: null,
  arabicScript: false,
  width: 360,
};

const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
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
  it("shows the logo by default, beside the reference", async () => {
    await render(<VerseShareCard {...base} />);
    expect(screen.getByTestId(VERSE_SHARE_PART.LOGO)).toBeTruthy();
    expect(screen.queryByTestId(VERSE_SHARE_PART.NAME)).toBeNull();
    expect(screen.getByText(base.reference)).toBeTruthy();
  });

  it("prints the name line in place of the logo", async () => {
    await render(<VerseShareCard {...base} mark={ShareMark.NAME} />);
    expect(screen.getByText(base.tagline)).toBeTruthy();
    expect(screen.queryByTestId(VERSE_SHARE_PART.LOGO)).toBeNull();
  });

  it("keeps the reference when the mark is hidden", async () => {
    await render(<VerseShareCard {...base} mark={ShareMark.HIDDEN} />);
    expect(screen.queryByTestId(VERSE_SHARE_PART.LOGO)).toBeNull();
    expect(screen.queryByTestId(VERSE_SHARE_PART.NAME)).toBeNull();
    expect(screen.getByText(base.reference)).toBeTruthy();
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

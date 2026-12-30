import { act, render, screen } from "@testing-library/react-native";
import type { QvpOrnaments } from "@quran.ws/qvp-react-native";
import { PixelRatio, Platform } from "react-native";

import { OrnateShareCard } from "@/components/quran/OrnateShareCard";
import { ORNATE_PART, SHARE_CANVAS } from "@/constants/ShareCard";
import { PlatformType } from "@/enums/app";
import { ShareLook, ShareSize } from "@/enums/quran";
import { qvpApi, qvpPassage, resetQvpApi } from "@/test-helpers/qvpMock";
import { styleOf } from "@/test-helpers/text";
import { MADINAH_KABIR } from "@/utils/engineDress";
import { ORNATE_LINE } from "@/utils/ornateShareCard";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    pageUri: (page: number) => `file:///pages/${String(page).padStart(3, "0")}.qvp`,
    wordsUri: (page: number) => `file:///words/${page}`,
  },
}));

const BOX = SHARE_CANVAS[ShareSize.SQUARE].box;
const HIDDEN = { includeHiddenElements: true } as const;
const HEX = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;
const set = { id: 1, list: [] } as unknown as QvpOrnaments;
const onDrawn = jest.fn();
const onFailed = jest.fn();

// The card is drawn at image size, so a point is an image pixel.
const card = (over: Partial<React.ComponentProps<typeof OrnateShareCard>> = {}) => (
  <OrnateShareCard
    look={ShareLook.CREAM}
    size={ShareSize.SQUARE}
    brand
    reference="Al-Baqarah 2:255"
    tagline="Nedaa"
    arabicScript={false}
    counter={null}
    width={SHARE_CANVAS[ShareSize.SQUARE].w}
    run={{ surah: 2, from: 255, to: 255 }}
    pages={{ band: 2, run: [42] }}
    ornaments={set}
    design={MADINAH_KABIR}
    cardIndex={0}
    onDrawn={onDrawn}
    onFailed={onFailed}
    {...over}
  />
);

const rowsOf = (count: number, line: number) => ({
  height: count * line,
  rows: Array.from({ length: count }, (_, i) => ({ y0: i * line, y1: (i + 1) * line })),
});
const passage = () => screen.getByTestId("qvp-passage-view", HIDDEN);
const settle = () => act(async () => {});

beforeEach(() => {
  resetQvpApi();
  onDrawn.mockClear();
  onFailed.mockClear();
  // A band across nearly the whole page, one line tall.
  qvpApi.surahHeadersView.mockResolvedValue([{ surah: 2, x0: 50, y0: 100, x1: 838, y1: 180 }]);
  qvpPassage.layout.mockReset().mockImplementation((line) => rowsOf(2, line));
});

describe("OrnateShareCard", () => {
  it("takes the band from the surah's opening page and the ayah from its own", async () => {
    await render(card());
    await settle();
    expect(screen.getByTestId("qvp-page-view", HIDDEN).props.pageUri).toBe("file:///pages/002.qvp");
    expect(passage().props).toMatchObject({
      pageUris: ["file:///pages/042.qvp"],
      surah: 2,
      from: 255,
      to: 255,
    });
  });

  // The engine's Android page view throws on any other spelling of a colour.
  it("gives the engine only hex colours", async () => {
    await render(card());
    await settle();
    const page = screen.getByTestId("qvp-page-view", HIDDEN).props;
    const verse = passage().props;
    expect(page.defaultInk).toMatch(HEX);
    expect(verse.ink).toMatch(HEX);
    for (const paper of [page.paperColor, verse.paperColor]) {
      expect(paper ?? "#000000").toMatch(HEX);
    }
  });

  it("puts the band in its window when the engine reports pixels", async () => {
    const placed = async () => {
      const { unmount } = await render(card());
      await settle();
      const { left, top } = styleOf(screen.getByTestId("qvp-page-view", HIDDEN));
      await unmount();
      return { left, top };
    };
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    const inPoints = await placed();
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    const ratio = PixelRatio.get();
    qvpApi.surahHeadersView.mockResolvedValue([
      { surah: 2, x0: 50 * ratio, y0: 100 * ratio, x1: 838 * ratio, y1: 180 * ratio },
    ]);
    expect(await placed()).toEqual(inPoints);
    jest.restoreAllMocks();
  });

  it("draws a run that fits at the largest line, on one card", async () => {
    await render(card());
    await settle();
    expect(passage().props.lineHeight).toBe(ORNATE_LINE.max);
    expect(onDrawn).toHaveBeenLastCalledWith([{ from: 255, to: 255 }]);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it("shrinks the line until a longer run fits", async () => {
    qvpPassage.layout.mockImplementation((line) => rowsOf(Math.ceil((line * 9) / 150), line));
    await render(card());
    await settle();
    const line = passage().props.lineHeight as number;
    expect(line).toBeLessThan(ORNATE_LINE.max);
    expect(line).toBeGreaterThan(ORNATE_LINE.floor);
    expect(onDrawn).toHaveBeenLastCalledWith([{ from: 255, to: 255 }]);
  });

  it("ends every card of a run on a whole ayah", async () => {
    // Five rows an ayah at any line: at the smallest line no card holds two.
    qvpPassage.layout.mockImplementation((line, { from, to }) => ({
      ...rowsOf((to - from + 1) * 5, line),
      words: [256, 257]
        .filter((ayah) => ayah >= from && ayah <= to)
        .map((ayah) => ({ ayah, x0: 0, x1: 500 })),
    }));
    const run = { surah: 2, from: 256, to: 257 };
    const { rerender } = await render(card({ run }));
    await settle();
    expect(onDrawn).toHaveBeenLastCalledWith([
      { from: 256, to: 256 },
      { from: 257, to: 257 },
    ]);
    const spans = screen
      .getAllByTestId("qvp-passage-view", HIDDEN)
      .map(({ props }) => [props.from, props.to]);
    expect(spans).toEqual([
      [256, 256],
      [257, 257],
    ]);
    const opacities = () =>
      screen.getAllByTestId(ORNATE_PART.PASSAGE, HIDDEN).map((view) => styleOf(view).opacity);
    expect(opacities()).toEqual([1, 0]);
    await rerender(card({ run, cardIndex: 1 }));
    expect(opacities()).toEqual([0, 1]);
  });

  it("keeps the band in one place on every card of a run", async () => {
    // The second ayah is twice as long as the first, and no card holds both.
    const length: Record<number, number> = { 256: 3, 257: 6 };
    qvpPassage.layout.mockImplementation((line, { from, to }) => {
      const ayahs = [256, 257].filter((ayah) => ayah >= from && ayah <= to);
      return {
        ...rowsOf(
          ayahs.reduce((sum, ayah) => sum + length[ayah], 0),
          line
        ),
        words: ayahs.map((ayah) => ({ ayah, x0: 0, x1: length[ayah] * 100 })),
      };
    });
    const run = { surah: 2, from: 256, to: 257 };
    const { rerender } = await render(card({ run }));
    await settle();
    expect(onDrawn.mock.lastCall?.[0]).toHaveLength(2);
    const bandTop = () => styleOf(screen.getByTestId(ORNATE_PART.BLOCK, HIDDEN)).top;
    const first = bandTop();
    await rerender(card({ run, cardIndex: 1 }));
    expect(bandTop()).toBe(first);
  });

  it("splits an ayah that passes one card at the smallest line, under a band on each", async () => {
    qvpPassage.layout.mockImplementation((line) => rowsOf(16, line));
    const { rerender } = await render(card());
    await settle();
    expect(passage().props.lineHeight).toBe(ORNATE_LINE.floor);
    const cards = onDrawn.mock.lastCall?.[0] as { from: number; to: number }[];
    expect(cards.length).toBeGreaterThan(1);
    expect(cards.every(({ from, to }) => from === 255 && to === 255)).toBe(true);

    const first = styleOf(screen.getByTestId(ORNATE_PART.PASSAGE, HIDDEN));
    expect(first.height).toBeLessThanOrEqual(BOX.h);
    await rerender(card({ cardIndex: 1 }));
    expect(screen.getByTestId(ORNATE_PART.BAND, HIDDEN)).toBeTruthy();
    // The second card shows the rows after the first card's.
    expect(styleOf(passage()).top).toBeLessThan(0);
  });

  it("fails once when the page has no band for the surah", async () => {
    qvpApi.surahHeadersView.mockResolvedValue([]);
    await render(card());
    await settle();
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onDrawn).not.toHaveBeenCalled();
  });

  it("fails when the passage cannot be laid out", async () => {
    qvpPassage.layout.mockReturnValue(null);
    await render(card());
    await settle();
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("fails once when the band and the passage both fail in one update", async () => {
    await render(card());
    await settle();
    const band = screen.getByTestId("qvp-page-view", HIDDEN);
    await act(async () => {
      band.props.onError();
      passage().props.onError();
    });
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("fails when the ornaments never arrive", async () => {
    jest.useFakeTimers();
    await render(card({ ornaments: null }));
    await act(async () => jest.advanceTimersByTime(10_000));
    expect(onFailed).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it("stays failed when the card draws after the wait", async () => {
    jest.useFakeTimers();
    await render(card({ ornaments: null }));
    await act(async () => jest.advanceTimersByTime(10_000));
    jest.useRealTimers();
    await screen.rerender(card());
    await settle();
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onDrawn).not.toHaveBeenCalled();
  });
});

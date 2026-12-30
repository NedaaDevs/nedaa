import { StyleSheet } from "react-native";
import { getTokenValue } from "tamagui";
import { act, screen, userEvent } from "@testing-library/react-native";

import ReaderAudioControl, { RECITER_HEIGHT } from "@/components/quran/ReaderAudioControl";
import { DownloadStatus, MushafVersion, QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranStore } from "@/stores/quran";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { renderWithTheme } from "@/test-helpers/theme";
import {
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type QuranQueueDescriptor,
} from "@/types/quran-audio";

jest.mock("moti", () => {
  const { View } = jest.requireActual("react-native");
  return { MotiView: View };
});
const mockGetRecitation = jest.fn();
const mockGetGlyphBounds = jest.fn();
const mockGetAyahsForPage = jest.fn();
const mockPlayFromHere = jest.fn();
const mockHasSurah = jest.fn();
const mockFetchManifest = jest.fn();
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    reciterOf: () => Promise.resolve(null),
    getRecitationById: (...args: unknown[]) => mockGetRecitation(...args),
  },
}));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getGlyphBounds: (...args: unknown[]) => mockGetGlyphBounds(...args),
    getAyahsForPage: (...args: unknown[]) => mockGetAyahsForPage(...args),
    getSurah: () => Promise.resolve({ ayahCount: 286 }),
  },
}));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { playFromHere: (...args: unknown[]) => mockPlayFromHere(...args) },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: { hasSurah: (...args: unknown[]) => mockHasSurah(...args) },
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: () => mockFetchManifest() },
}));
jest.mock("@/components/quran/ReaderReciterSheet", () => ({ ReaderReciterSheet: () => null }));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetRecitation.mockResolvedValue(null);
  mockGetGlyphBounds.mockResolvedValue([]);
  mockGetAyahsForPage.mockResolvedValue([]);
  mockHasSurah.mockResolvedValue(false);
  mockFetchManifest.mockResolvedValue({ baseUrl: "https://cdn.test" });
  useQuranStore.setState({ versionDownloads: {} });
});

type Style = Parameters<typeof StyleSheet.flatten>[0];

// Each icon control in the card's row, with the size it draws at each scale.
const CONTROLS = [
  { label: "quran.reader.downloadSurah", small: 36, big: 44 },
  { label: "a11y.quran.readAlong", small: 38, big: 44 },
  { label: "a11y.quran.listen.play", small: 40, big: 54 },
  { label: "a11y.quran.listen.goToPlaying", small: 36, big: 44 },
  { label: "common.stop", small: 36, big: 44 },
] as const;

// Tamagui hands its stacks' spacing on as one value per side; the two sides
// of an axis must match, or the box sits off its centre.
const side = (flat: Record<string, unknown>, prop: string, a: string, b: string) => {
  const [first, second] = [a, b].map((at) => Number(flat[`${prop}${at}`] ?? flat[prop] ?? 0));
  if (first !== second) throw new Error(`${prop}${a} ${first} is not ${prop}${b} ${second}`);
  return first;
};

const box = (style: Style) => {
  const flat: Record<string, unknown> = { ...StyleSheet.flatten(style) };
  return {
    width: Number(flat.width),
    height: Number(flat.height),
    // The room the layout gives the box: its size less any negative margin.
    footprintX: Number(flat.width) + 2 * side(flat, "margin", "Left", "Right"),
    footprintY: Number(flat.height) + 2 * side(flat, "margin", "Top", "Bottom"),
    padX: side(flat, "padding", "Left", "Right"),
    padY: side(flat, "padding", "Top", "Bottom"),
    marginX: side(flat, "margin", "Left", "Right"),
    marginY: side(flat, "margin", "Top", "Bottom"),
  };
};

// A box's height and the room it gives back above and below.
const reach = (style: Style) => {
  const flat: Record<string, unknown> = { ...StyleSheet.flatten(style) };
  const at = (prop: string) => Number(flat[prop] ?? 0);
  return {
    height: at("minHeight"),
    up: 0 - at("marginTop"),
    down: 0 - at("marginBottom"),
    padTop: at("paddingTop"),
    padBottom: at("paddingBottom"),
  };
};

const control = (label: string) => screen.getByLabelText(i18n.t(label));

// The touch floor, as the app's token sets it.
const target = () => getTokenValue("$target", "size");

const AYAH_QUEUE: QuranQueueDescriptor = {
  kind: QURAN_QUEUE_KIND.AYAH,
  surah: 2,
  fromAyah: 255,
  toAyah: 255,
  recitationId: "reciter",
};

const renderCard = async (big: boolean) => {
  usePreferencesStore.setState({ largeControls: big });
  useQuranAudioStore.setState({
    playerState: QURAN_PLAYER_STATE.PAUSED,
    queue: AYAH_QUEUE,
  });
  await renderWithTheme(
    <ReaderAudioControl quranTheme={QuranTheme.SEPIA} visible onLocate={jest.fn()} />
  );
};

// The card's height: its padding, the reciter's drawn height, the gap and
// the row's tallest control.
const cardHeight = (card: Style, tallest: number) => {
  const flat: Record<string, unknown> = { ...StyleSheet.flatten(card) };
  const at = (prop: string) => Number(flat[prop] ?? 0);
  return at("paddingTop") + RECITER_HEIGHT + at("gap") + tallest + at("paddingBottom");
};

// Each scale: the reciter box's reach up and down, and the card's height.
const SCALES = [
  { scale: "regular", big: false, reach: [10, 4], card: 94 },
  { scale: "larger", big: true, reach: [8, 6], card: 108 },
] as const;

describe.each(SCALES)("ReaderAudioControl, $scale controls", ({ big, ...want }) => {
  it.each(CONTROLS)("gives $label a 44 pt box that takes no more room", async (item) => {
    await renderCard(big);
    const own = box(control(item.label).props.style);
    expect(own.width).toBeGreaterThanOrEqual(target());
    expect(own.height).toBeGreaterThanOrEqual(target());
    expect(own.footprintX).toBe(big ? item.big : item.small);
    expect(own.footprintY).toBe(big ? item.big : item.small);
  });

  it("keeps the play disc at its drawn size inside the grown box", async () => {
    await renderCard(big);
    const play = control("a11y.quran.listen.play");
    const [inner] = play.children;
    const style = typeof inner === "string" ? undefined : inner?.props.style;
    expect(box(style)).toMatchObject({ width: big ? 54 : 40, height: big ? 54 : 40 });
    // Native clamps a corner past half the side: a full circle at any size.
    const pill = getTokenValue("$pill", "radius");
    expect(StyleSheet.flatten(style)).toMatchObject({
      borderTopLeftRadius: pill,
      borderTopRightRadius: pill,
      borderBottomLeftRadius: pill,
      borderBottomRightRadius: pill,
    });
  });

  // iOS takes a touch only inside every parent's frame.
  it("grows the row's frame to hold each box without moving the row", async () => {
    await renderCard(big);
    const row = box(control("common.stop").parent?.props.style);
    const growth = Math.max(...CONTROLS.map((c) => (target() - (big ? c.big : c.small)) / 2));
    const tallest = Math.max(...CONTROLS.map((c) => (big ? c.big : c.small)));
    expect(tallest + 2 * row.padY).toBeGreaterThanOrEqual(target());
    expect(row.padX).toBeGreaterThanOrEqual(growth);
    expect(row.marginX + row.padX).toBe(0);
    expect(row.marginY + row.padY).toBe(0);
  });

  it("gives the reciter's button a box held by its frame without moving the card", async () => {
    await renderCard(big);
    const button = control("quran.reader.chooseReciter");
    const own = reach(button.props.style);
    const frame = reach(button.parent?.props.style);
    expect(button.props.hitSlop).toBeUndefined();
    expect(own.height - own.up - own.down).toBe(RECITER_HEIGHT);
    expect(frame).toMatchObject({ padTop: own.up, padBottom: own.down });
    expect([frame.up, frame.down]).toEqual([own.up, own.down]);
    expect([own.up, own.down]).toEqual(want.reach);
    expect([own.padTop, own.padBottom]).toEqual([own.up, own.down]);
    // The text and chevron sit where they draw: the box's content area is the
    // drawn footprint, from its top edge.
    expect(own.height - own.padTop - own.padBottom).toBe(RECITER_HEIGHT);
    expect(own.padTop - own.up).toBe(0);
    expect(own.height).toBe(target());
  });

  // iOS drops a touch outside the card, and the row's boxes own their room.
  it("keeps the reciter's box inside the card's padding and the free gap", async () => {
    await renderCard(big);
    const button = control("quran.reader.chooseReciter");
    const own = reach(button.props.style);
    const card = button.parent?.parent;
    const flat: Record<string, unknown> = { ...StyleSheet.flatten(card?.props.style) };
    const row = box(control("common.stop").parent?.props.style);
    expect(own.up).toBeLessThanOrEqual(Number(flat.paddingTop));
    expect(own.down).toBeLessThanOrEqual(Number(flat.gap) - row.padY);
    const tallest = Math.max(...CONTROLS.map((c) => (big ? c.big : c.small)));
    expect(cardHeight(card?.props.style, tallest)).toBe(want.card);
  });

  it("gives every control a box of at least 44 pt, the reciter too", async () => {
    await renderCard(big);
    for (const { label } of CONTROLS) {
      const own = box(control(label).props.style);
      expect(Math.min(own.width, own.height)).toBeGreaterThanOrEqual(target());
    }
    const reciter = reach(control("quran.reader.chooseReciter").props.style);
    expect(reciter.height).toBeGreaterThanOrEqual(target());
  });
});

it("reads no box whose margins differ on one axis", () => {
  expect(() => box({ marginLeft: -4, marginRight: 0 })).toThrow("marginLeft -4");
});

describe("the page's first ayah", () => {
  const PAGE = 43;
  const RECITATION = { id: "reciter", fileFormat: "mp3" };

  const PAGE_TEXT = [
    { surahNumber: 2, ayahNumber: 258, text: "" },
    { surahNumber: 2, ayahNumber: 259, text: "" },
  ];

  const renderIdle = async (installed: boolean, pageText = Promise.resolve(PAGE_TEXT)) => {
    useQuranStore.setState({
      currentPage: PAGE,
      currentVersion: MushafVersion.V1,
      versionDownloads: installed
        ? { [MushafVersion.V1]: { status: DownloadStatus.COMPLETE, progress: null } }
        : {},
    });
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.IDLE, queue: null });
    mockGetRecitation.mockResolvedValue(RECITATION);
    mockGetGlyphBounds.mockResolvedValue([
      { surahNumber: 2, ayahNumber: 256, isMarker: true },
      { surahNumber: 2, ayahNumber: 257, isMarker: false },
    ]);
    mockGetAyahsForPage.mockReturnValue(pageText);
    return renderWithTheme(<ReaderAudioControl quranTheme={QuranTheme.SEPIA} visible />);
  };

  it("comes from the Quran text when the edition is not installed", async () => {
    await renderIdle(false);
    await userEvent.press(control("a11y.quran.listen.play"));
    expect(mockGetAyahsForPage).toHaveBeenCalledWith(PAGE);
    expect(mockPlayFromHere).toHaveBeenCalledWith(2, 258);
    expect(mockHasSurah).toHaveBeenCalledWith(RECITATION.id, 2, 286, RECITATION.fileFormat);
    expect(mockGetGlyphBounds).not.toHaveBeenCalled();
  });

  it("comes from the edition's own page when it is installed", async () => {
    await renderIdle(true);
    await userEvent.press(control("a11y.quran.listen.play"));
    expect(mockGetGlyphBounds).toHaveBeenCalledWith(MushafVersion.V1, PAGE);
    expect(mockPlayFromHere).toHaveBeenCalledWith(2, 257);
    expect(mockGetAyahsForPage).not.toHaveBeenCalled();
  });

  it("asks for no recitation or manifest once the card has gone", async () => {
    const { promise, resolve } = Promise.withResolvers<typeof PAGE_TEXT>();
    const view = await renderIdle(false, promise);
    await view.unmount();
    await act(async () => resolve(PAGE_TEXT));
    expect(mockGetAyahsForPage).toHaveBeenCalledTimes(1);
    expect(mockGetRecitation).not.toHaveBeenCalled();
    expect(mockFetchManifest).not.toHaveBeenCalled();
  });
});

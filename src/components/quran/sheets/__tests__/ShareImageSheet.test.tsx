import React from "react";
import { ScrollView, StyleSheet } from "react-native";
import { act, fireEvent, render, screen, userEvent } from "@testing-library/react-native";

import ShareImageSheet from "@/components/quran/sheets/ShareImageSheet";
import {
  DownloadStatus,
  MushafVersion,
  QuranTheme,
  ShareCardStyle,
  type QuranThemeType,
} from "@/enums/quran";
import { EngineOrnamentKind } from "@/enums/quranReader";
import { useDebugModeStore } from "@/stores/debugMode";
import { useQuranStore } from "@/stores/quran";
import i18n from "@/localization/i18n";
import { AppLocale } from "@/enums/app";
import { ThemeProvider } from "@/test-helpers/theme";
import { captureAndShare } from "@/utils/shareCard";
import { qvpApi, qvpPassage, resetQvpApi } from "@/test-helpers/qvpMock";
import { styleOf } from "@/test-helpers/text";
import { STEPPER_PART } from "@/components/ui/stepper";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { contrast } from "@/utils/colourContrast";
import { MADINAH_KABIR } from "@/utils/engineDress";
import {
  ORNATE_BAND_DEBUG_LABEL,
  SHARE_LOOK_ROW,
  SHARE_PREVIEW_EDGE,
  SHARE_PREVIEW_WAIT,
} from "@/constants/ShareCard";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { SHARE_VERSES } from "@/utils/__tests__/fixtures/shareVerses";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@gorhom/bottom-sheet", () => {
  const { ScrollView } = jest.requireActual<typeof import("react-native")>("react-native");
  return { BottomSheetScrollView: ScrollView };
});
let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@/components/quran/AyahImage", () => ({ __esModule: true, default: () => null }));
jest.mock("@/utils/shareCard", () => ({
  ...jest.requireActual("@/utils/shareCard"),
  captureAndShare: jest.fn(async () => true),
}));

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
let mockCanRun = true;
jest.mock("@/services/quran-engine/engineSupport", () => ({ canRunEngine: () => mockCanRun }));
let mockInstall: DownloadStatus;
jest.mock("@/hooks/useEngineData", () => ({
  useEngineInstall: () => ({ state: { status: mockInstall } }),
}));
/** A second band design, for the debug picker. */
const OTHER_DESIGN = "mushaf-warsh";
const mockSet = {
  id: 1,
  list: [MADINAH_KABIR, OTHER_DESIGN].map((style, index) => ({
    index,
    kind: EngineOrnamentKind.SURAH_HEADER,
    style,
    riwayah: style,
    parts: [],
  })),
};
let mockOrnaments = true;
jest.mock("@/hooks/useEngineOrnaments", () => ({
  useOrnamentsInstalled: () => mockOrnaments,
  useEngineOrnaments: (on: boolean) => (on && mockOrnaments ? mockSet : null),
}));
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    pageUri: (p: number) => `file:///${p}.qvp`,
    wordsUri: (p: number) => `file:///${p}`,
  },
}));

const shared = captureAndShare as jest.MockedFunction<typeof captureAndShare>;

type Verse = { surah: number; ayah: number; text: string };
const show = (
  verse: Verse,
  {
    imageAvailable = false,
    quranTheme = QuranTheme.SEPIA,
    isRTL = false,
  }: { imageAvailable?: boolean; quranTheme?: QuranThemeType; isRTL?: boolean } = {}
) =>
  render(
    <ThemeProvider isRTL={isRTL}>
      <ShareImageSheet
        surah={verse.surah}
        ayah={verse.ayah}
        version={MushafVersion.V1}
        page={1}
        text={verse.text}
        surahName="Al-Baqarah"
        ayahRef={String(verse.ayah)}
        quranTheme={quranTheme}
        imageAvailable={imageAvailable}
        onClose={() => {}}
      />
    </ThemeProvider>
  );

const HIDDEN = { includeHiddenElements: true } as const;
const radio = (name: string) => screen.getByRole("radio", { name });

beforeEach(() => {
  shared.mockClear();
  useQuranStore.setState({ shareStyle: ShareCardStyle.TEXT, shareIncludeLogo: true });
  mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  mockCanRun = true;
  mockInstall = DownloadStatus.IDLE;
  mockOrnaments = true;
});
afterEach(() => setWindow(PHONE));

describe("ShareImageSheet", () => {
  it.each(Object.values(QuranTheme))("keeps the sheet's words readable on %s", async (theme) => {
    await show(SHARE_VERSES.short, { quranTheme: theme });
    const { background, frameColor } = QURAN_THEME_COLORS[theme];
    const colorOf = (words: string) => String(styleOf(screen.getByText(words)).color);
    expect(contrast(colorOf("Square"), frameColor)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colorOf("Share"), frameColor)).toBeGreaterThanOrEqual(4.5);
    const name = screen.getByRole("radio", { name: /^Background: /, checked: true }).props
      .accessibilityLabel as string;
    expect(contrast(colorOf(name.replace("Background: ", "")), background)).toBeGreaterThanOrEqual(
      4.5
    );
  });

  it.each([
    { direction: "right-to-left", isRTL: true, calls: [[{ animated: false }]] },
    { direction: "left-to-right", isRTL: false, calls: [] },
  ])("opens the row of looks at its start in a $direction app", async ({ isRTL, calls }) => {
    const toStart = jest.spyOn(ScrollView.prototype, "scrollToEnd").mockImplementation(() => {});
    await show(SHARE_VERSES.short, { isRTL });
    await fireEvent(screen.getByTestId(SHARE_LOOK_ROW), "contentSizeChange", 860, 56);
    expect(toStart.mock.calls).toEqual(calls);
    toStart.mockRestore();
  });

  it("offers every ready look, starting on the reader's paper", async () => {
    await show(SHARE_VERSES.short);
    expect(screen.getAllByRole("radio", { name: /^Background: / })).toHaveLength(14);
    expect(radio("Background: Cream paper").props.accessibilityState).toMatchObject({
      checked: true,
    });

    await userEvent.setup().press(radio("Background: Night"));
    expect(radio("Background: Night").props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText("Night")).toBeTruthy();
  });

  it("shows the brand line by default and hides it with the switch", async () => {
    await show(SHARE_VERSES.short);
    const toggle = screen.getByRole("switch", { name: "Show Nedaa logo" });
    expect(toggle).toBeChecked();
    expect(screen.getByText("Nedaa", HIDDEN)).toBeTruthy();

    await userEvent.setup().press(toggle);
    expect(screen.getByRole("switch", { name: "Show Nedaa logo" })).not.toBeChecked();
    expect(screen.queryByText("Nedaa", HIDDEN)).toBeNull();
    expect(useQuranStore.getState().shareIncludeLogo).toBe(false);
  });

  it("opens with the last choice", async () => {
    useQuranStore.setState({ shareIncludeLogo: false });
    await show(SHARE_VERSES.short);
    expect(screen.getByRole("switch", { name: "Show Nedaa logo" })).not.toBeChecked();
    expect(screen.queryByText("Nedaa", HIDDEN)).toBeNull();
  });

  it("keeps the choice past a restart", () => {
    useQuranStore.setState({ shareIncludeLogo: false });
    const { partialize } = useQuranStore.persist.getOptions();
    expect(partialize?.(useQuranStore.getState())).toMatchObject({ shareIncludeLogo: false });
  });

  it("gives the switch a whole row to press", async () => {
    await show(SHARE_VERSES.short);
    expect(StyleSheet.flatten(screen.getByRole("switch").props.style)).toMatchObject({
      minHeight: 44,
    });
  });

  it("names the switch through its own accessibility key", async () => {
    const shipped = i18n.t("a11y.share.includeLogo");
    i18n.addResource(AppLocale.EN, "translation", "a11y.share.includeLogo", "Brand line");
    try {
      await show(SHARE_VERSES.short);
      expect(screen.getByRole("switch", { name: "Brand line" })).toBeTruthy();
    } finally {
      i18n.addResource(AppLocale.EN, "translation", "a11y.share.includeLogo", shipped);
    }
  });

  it("writes the hint in the sheet's ink, like the switch label", async () => {
    await show(SHARE_VERSES.short);
    const hint = StyleSheet.flatten(screen.getByText(i18n.t("quran.share.markHint")).props.style);
    const label = StyleSheet.flatten(screen.getByText("Show Nedaa logo").props.style);
    expect(hint.color).toBe(label.color);
  });

  it("shares a long verse one image at a time", async () => {
    await show(SHARE_VERSES.debt);
    expect(screen.getByText("This verse fills 2 images.")).toBeTruthy();

    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: "Share image 1 of 2" }));
    expect(shared).toHaveBeenCalledWith(expect.objectContaining({ fileName: "nedaa-2-282-1" }));

    await user.press(screen.getByRole("button", { name: "Share image 2 of 2" }));
    expect(shared).toHaveBeenLastCalledWith(expect.objectContaining({ fileName: "nedaa-2-282-2" }));
  });

  it("fits the long verse in one Story image", async () => {
    await show(SHARE_VERSES.debt);
    await userEvent.setup().press(radio("Story"));
    expect(screen.queryByText("This verse fills 2 images.")).toBeNull();
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
  });

  it("outlines the preview, and keeps the outline out of the shared image", async () => {
    await show(SHARE_VERSES.short);
    const edge = screen.getByTestId(SHARE_PREVIEW_EDGE, HIDDEN);
    expect(styleOf(edge)).toMatchObject({
      borderWidth: 1,
      borderColor: QURAN_THEME_COLORS[QuranTheme.SEPIA].frameColor,
    });
    // The captured card sits deeper, inside the scaled view beside the edge.
    expect(edge.parent).toBe(screen.getByRole("image"));
  });

  it("offers the same switch on the Mushaf card", async () => {
    useQuranStore.setState({ shareStyle: ShareCardStyle.IMAGE });
    await show(SHARE_VERSES.short, { imageAvailable: true });
    expect(screen.queryAllByRole("radio", { name: /^Background: / })).toHaveLength(0);
    await userEvent.setup().press(screen.getByRole("switch", { name: "Show Nedaa logo" }));
    expect(useQuranStore.getState().shareIncludeLogo).toBe(false);
    expect(screen.queryByText("Nedaa", HIDDEN)).toBeNull();
  });

  it.each([
    { name: "no inset", insets: 0, width: 300 },
    { name: "a camera column on each side", insets: 100, width: 234 },
  ])("fits the preview to the room between side insets: $name", async ({ insets, width }) => {
    mockInsets = { top: 0, right: insets, bottom: 0, left: insets };
    await setWindow(WINDOWS.duoOuter);
    await show(SHARE_VERSES.short);

    expect(styleOf(screen.getByRole("image"))?.width).toBe(width);
  });
});

describe("the ornate card", () => {
  const rows = (count: number) => (line: number) => ({
    height: count * line,
    rows: Array.from({ length: count }, (_, i) => ({ y0: i * line, y1: (i + 1) * line })),
  });
  const open = async (verse: Verse = SHARE_VERSES.kursi) => {
    const view = await show(verse);
    await act(async () => {});
    return view;
  };
  const passage = () => screen.getByTestId("qvp-passage-view", HIDDEN).props;
  const shareButton = () => screen.getByRole("button", { name: /^Share/ });
  const more = () => screen.getByTestId(STEPPER_PART.INCREMENT, HIDDEN);
  // The stepper repeats while held, so a tap ends at once and counts one step.
  const tapMore = async () => {
    await act(async () => fireEvent(more(), "pressIn"));
    await act(async () => fireEvent(more(), "pressOut"));
  };

  beforeEach(() => {
    mockInstall = DownloadStatus.COMPLETE;
    useQuranStore.setState({ shareStyle: ShareCardStyle.ORNATE });
    useDebugModeStore.setState({ isEnabled: false });
    resetQvpApi();
    qvpApi.surahHeadersView.mockResolvedValue([
      { surah: 2, x0: 10, y0: 20, x1: 280, y1: 50 },
      { surah: 55, x0: 10, y0: 20, x1: 280, y1: 50 },
    ]);
    qvpPassage.layout.mockReset().mockImplementation(rows(2));
  });

  it("comes after the text card, which stays the one a new reader gets", async () => {
    useQuranStore.setState({ shareStyle: useQuranStore.getInitialState().shareStyle });
    await open();
    const names = screen.getAllByRole("radio").map((r) => r.props.accessibilityLabel as string);
    expect(names.slice(0, 2)).toEqual(["Text", "Ornate"]);
    expect(radio("Text").props.accessibilityState).toMatchObject({ checked: true });
  });

  it("is a third style, offered once the engine's pages are on the phone", async () => {
    useQuranStore.setState({ shareStyle: ShareCardStyle.TEXT });
    await show(SHARE_VERSES.kursi, { imageAvailable: true });
    const user = userEvent.setup();
    expect(radio("Text").props.accessibilityState).toMatchObject({ checked: true });
    await user.press(radio("Ornate"));
    expect(radio("Ornate").props.accessibilityState).toMatchObject({ checked: true });
    expect(passage()).toMatchObject({ surah: 2, from: 255, to: 255 });
  });

  it.each([
    ["the pages are not on the phone", () => (mockInstall = DownloadStatus.IDLE)],
    ["the phone cannot run the engine", () => (mockCanRun = false)],
    ["the ornaments are not on the phone", () => (mockOrnaments = false)],
  ])("falls back to the text card when %s", async (_why, arrange) => {
    arrange();
    await open();
    expect(screen.queryByRole("radio", { name: "Ornate" })).toBeNull();
    expect(screen.queryByTestId("qvp-passage-view", HIDDEN)).toBeNull();
    expect(shareButton().props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("extends the run from the opened ayah, in the reference and the file's name", async () => {
    await open();
    expect(screen.getByText("Al-Baqarah 2:255", HIDDEN)).toBeTruthy();
    const user = userEvent.setup();
    await tapMore();
    await tapMore();
    await act(async () => {});
    expect(passage()).toMatchObject({ from: 255, to: 257 });
    expect(screen.getByText("Al-Baqarah 2:255–257", HIDDEN)).toBeTruthy();
    await user.press(shareButton());
    expect(shared.mock.lastCall?.[0]).toMatchObject({ fileName: "nedaa-2-255-257" });
  });

  it("names on each image only the ayahs it shows", async () => {
    // Five rows an ayah at any line: at the smallest line no card holds two.
    qvpPassage.layout.mockImplementation((line, { from, to }) => ({
      ...rows((to - from + 1) * 5)(line),
      words: [255, 256]
        .filter((ayah) => ayah >= from && ayah <= to)
        .map((ayah) => ({ ayah, x0: 0, x1: 500 })),
    }));
    await open();
    const user = userEvent.setup();
    await tapMore();
    await act(async () => {});
    expect(screen.getByText("Al-Baqarah 2:255", HIDDEN)).toBeTruthy();
    expect(screen.getByRole("image", { name: "Al-Baqarah 2:255" })).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Share image 1 of 2" }));
    expect(screen.getByText("Al-Baqarah 2:256", HIDDEN)).toBeTruthy();
    expect(screen.queryByText("Al-Baqarah 2:255–256", HIDDEN)).toBeNull();
    await user.press(screen.getByRole("button", { name: "Share image 2 of 2" }));
    expect(shared.mock.calls.map(([{ fileName }]) => fileName)).toEqual([
      "nedaa-2-255-1",
      "nedaa-2-256-2",
    ]);
  });

  it("shows that a slow card is on its way, then clears", async () => {
    jest.useFakeTimers();
    let measured = (_: unknown[]) => {};
    qvpApi.surahHeadersView.mockReturnValue(new Promise((done) => (measured = done)));
    await open();
    expect(screen.queryByTestId(SHARE_PREVIEW_WAIT, HIDDEN)).toBeNull();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(screen.getByTestId(SHARE_PREVIEW_WAIT, HIDDEN)).toBeTruthy();
    await act(async () => measured([{ surah: 2, x0: 50, y0: 100, x1: 838, y1: 180 }]));
    expect(screen.queryByTestId(SHARE_PREVIEW_WAIT, HIDDEN)).toBeNull();
    jest.useRealTimers();
  });

  it("offers no longer run at the surah's end", async () => {
    await open({ ...SHARE_VERSES.kursi, ayah: 286 });
    expect(screen.queryByTestId(STEPPER_PART.INCREMENT, HIDDEN)).toBeNull();
  });

  it("walks through the cards of a long run", async () => {
    qvpPassage.layout.mockImplementation(rows(14));
    await open();
    expect(screen.getByText(/^This verse fills \d images\.$/)).toBeTruthy();
    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: /^Share image 1 of/ }));
    expect(shared.mock.lastCall?.[0]).toMatchObject({ fileName: "nedaa-2-255-1" });
    expect(screen.getByRole("button", { name: /^Share image 2 of/ })).toBeTruthy();
  });

  it("holds the share button until the card is drawn", async () => {
    qvpApi.surahHeadersView.mockReturnValue(new Promise(() => {}));
    await open();
    expect(shareButton().props.accessibilityState).toMatchObject({ disabled: true });
    await userEvent.setup().press(shareButton());
    expect(shared).not.toHaveBeenCalled();
  });

  it("holds the share button again when a size drawn before is drawn anew", async () => {
    await open();
    expect(shareButton().props.accessibilityState).toMatchObject({ disabled: false });
    qvpApi.surahHeadersView.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    await user.press(radio("Story"));
    await user.press(radio("Square"));
    expect(shareButton().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("keeps the drawn card when its own size is chosen again", async () => {
    await open();
    await userEvent.setup().press(radio("Square"));
    expect(shareButton().props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("says so when the card cannot be drawn, and shares nothing", async () => {
    qvpPassage.layout.mockReturnValue(null);
    await open();
    expect(screen.getByText(/^This image couldn’t be drawn\./)).toBeTruthy();
    expect(shareButton().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("keeps the band's designs for debug mode", async () => {
    await open();
    expect(screen.queryByText(ORNATE_BAND_DEBUG_LABEL)).toBeNull();
    const dress = () => screen.getByTestId("qvp-page-view", HIDDEN).props.dress;
    expect(dress()).toMatchObject({ surahHeader: MADINAH_KABIR });

    await act(async () => useDebugModeStore.setState({ isEnabled: true }));
    await userEvent.setup().press(radio(OTHER_DESIGN));
    expect(dress()).toMatchObject({ surahHeader: OTHER_DESIGN });

    await act(async () => useDebugModeStore.setState({ isEnabled: false }));
    expect(dress()).toMatchObject({ surahHeader: MADINAH_KABIR });
  });
});

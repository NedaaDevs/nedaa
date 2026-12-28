import { type ComponentProps, useState } from "react";
import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { AccessibilityInfo, Dimensions, Share, StyleSheet } from "react-native";
import { getTokenValue } from "tamagui";

import EngineAyahSheet from "@/components/quran/engine/sheet/EngineAyahSheet";
import { HIGHLIGHT_PICKER } from "@/components/quran/engine/sheet/HighlightPicker";
import type { AyahJump, AyahPress } from "@/components/quran/engine/sheet/pagePress";
import { HIGHLIGHT_COLOR_ORDER } from "@/constants/Quran";
import config from "../../../../../../tamagui.config";
import { AppLocale, AppMode } from "@/enums/app";
import { AyahSubViewKind, BookmarkColor, HighlightColor, QuranTheme } from "@/enums/quran";
import { EngineScheme, PageTone, ReaderView } from "@/enums/quranReader";
import { TAJWEED_FAMILY } from "@/constants/tajweedFamilies";
import { tajweedPaletteFor } from "@/utils/engineTajweed";
import i18n from "@/localization/i18n";
import { QuranContentDB } from "@/services/quran-content-db";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { useHighlightStore } from "@/stores/quranHighlights";
import { useQuranReaderStore } from "@/stores/quranReader";
import { useToastStore } from "@/stores/toast";
import { ACTIONSHEET_PART, ActionsheetOverlay } from "@/components/ui/actionsheet";
import { useSheetLayerUp } from "@/components/ui/actionsheet/cover";
import { TOAST_HOST_PART, ToastHost } from "@/components/ToastHost";
import { toastLabel } from "@/components/ui/toast";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { TOAST_KIND } from "@/constants/Toast";
import { HAPTIC, clearHaptics } from "@/test-helpers/hapticMock";
import { touchShare } from "@/components/ui/pressable/touchPad";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { SHEET_CHROME_PART } from "@/constants/SheetChrome";
import { BOTTOM_SHEET_PART, holdSheetsLeaving, modalProps } from "@/test-helpers/bottomSheetMock";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { resetQvpApi } from "@/test-helpers/qvpMock";
import { similarGroup } from "@/test-helpers/mutashabihat";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";
import { isolateName } from "@/utils/digits";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default
);
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
// Installed pages with a tajweed set; page 456 carries its entries.
const mockData = { tajweed: false };
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    hasTajweed: () => mockData.tajweed,
    subscribe: () => () => {},
    tajweedEntries: (page: number) =>
      page === 456
        ? jest.requireActual("@/utils/__tests__/fixtures/tajweed/page456").PAGE_456_ENTRIES
        : [],
    pageWords: (page: number) => new Map(page === 456 ? [["38:43:3", "أَهۡلَهُۥ"]] : []),
  },
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useSegments: () => [] }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAyah: jest.fn(), getMutashabihatGroupForAyah: jest.fn() },
}));
// What the player was asked to play, in order.
const mockPlays: string[] = [];
// Whether the player reports that playback started.
const mockPlayback = { starts: true, repeats: true };
type MockRef = { surah: number; ayah: number };
jest.mock("@/services/quran-audio/quranAudioPlayer", () => {
  // Prototype methods that read `this`, as the real player's do.
  class MockPlayer {
    private add(what: string) {
      mockPlays.push(what);
      return mockPlayback.starts;
    }
    async playAyah(surah: number, ayah: number) {
      return this.add(`ayah ${surah}:${ayah}`);
    }
    async playFromHere(surah: number, ayah: number) {
      return this.add(`from ${surah}:${ayah}`);
    }
    async playRepeat(choice: {
      from: MockRef;
      to: MockRef;
      each: number;
      passage: number | string;
    }) {
      const { from, to, each, passage } = choice;
      return this.add(
        `repeat ${from.surah}:${from.ayah}-${to.surah}:${to.ayah} x${each} x${passage}`
      );
    }
    async canRepeat() {
      return mockPlayback.repeats;
    }
  }
  return { quranAudioPlayer: new MockPlayer() };
});
// The sub-view and share sheet have their own suites; here, that they open.
jest.mock("@/components/quran/sheets/AyahSubView", () => {
  const { Pressable, Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({
      kind,
      tajweed,
      onGoTo,
    }: {
      kind: string;
      tajweed: { index: number; hex: string; words: string[] }[];
      onGoTo: (surah: number, ayah: number, page: number) => void;
    }) => (
      <>
        <MockText testID="sub-view-tajweed">{tajweed.map((s) => s.hex).join(" ")}</MockText>
        <MockText testID="sub-view-words">{tajweed.flatMap((s) => s.words).join(" ")}</MockText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="3:7"
          onPress={() => onGoTo(3, 7, 999)}>
          <MockText testID="sub-view">{kind}</MockText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="no such ayah"
          onPress={() => onGoTo(999, 1, 0)}
        />
      </>
    ),
  };
});
jest.mock("@/components/quran/sheets/ShareImageSheet", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ imageAvailable }: { imageAvailable: boolean }) => (
      <MockText testID="share-sheet">{`image ${imageAvailable}`}</MockText>
    ),
  };
});

const WORD = "ٱلرُّسُلُ";
const TEXT = "ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ";
// The page the page reader stores for 2:255.
const DB_PAGE = 42;
const t = i18n.t.bind(i18n);

async function renderSheet(
  target: AyahPress,
  more: {
    onGoTo?: (jump: AyahJump) => void;
    view?: ReaderView;
    phone?: TestTheme;
    page?: ComponentProps<typeof EngineAyahSheet>["quranTheme"];
  } = {}
) {
  const onClose = jest.fn();
  const utils = await renderWithTheme(
    <EngineAyahSheet
      target={target}
      quranTheme={more.page ?? QuranTheme.LIGHT}
      onClose={onClose}
      onGoTo={more.onGoTo}
      view={more.view}
    />,
    { theme: more.phone }
  );
  return { ...utils, onClose };
}

// As the reader and root layout mount it: an open sheet's layer draws the toast,
// and the root draws it once no layer is up. gorhom's portal drops the layer a
// render after the sheet unmounts, so the close lands on a later task.
type InReaderProps = {
  target: AyahPress;
  onClose: () => void;
  onGoTo?: ComponentProps<typeof EngineAyahSheet>["onGoTo"];
};
const InReader = ({ target, onClose, onGoTo }: InReaderProps) => {
  const [open, setOpen] = useState(true);
  const layerUp = useSheetLayerUp();
  const close = () => {
    onClose();
    setTimeout(() => setOpen(false), 0);
  };
  return (
    <>
      <ActionsheetOverlay value={<ToastHost />}>
        {open ? (
          <EngineAyahSheet
            target={target}
            quranTheme={QuranTheme.LIGHT}
            onClose={close}
            onGoTo={onGoTo}
          />
        ) : null}
      </ActionsheetOverlay>
      {layerUp ? null : <ToastHost />}
    </>
  );
};

const renderInReader = async (target: AyahPress, onGoTo?: InReaderProps["onGoTo"]) => {
  const onClose = jest.fn();
  const utils = await renderWithTheme(
    <InReader target={target} onClose={onClose} onGoTo={onGoTo} />
  );
  return { ...utils, onClose };
};

// Lets a close the sheet asked for land.
const closed = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

// Lets the sheet's quran.db reads resolve.
const settle = () => act(async () => {});

// Where each named button sits among the sheet's buttons, top to bottom.
const positions = (names: (string | RegExp)[]) => {
  const all = screen.getAllByRole("button");
  return names.map((name) => all.indexOf(screen.getByRole("button", { name })));
};

beforeEach(() => {
  resetQvpApi();
  jest.clearAllMocks();
  mockPlays.length = 0;
  mockPlayback.starts = true;
  mockPlayback.repeats = true;
  jest.mocked(QuranContentDB.getAyah).mockResolvedValue({ text: TEXT, page: DB_PAGE });
  jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(null);
  useHighlightStore.setState({ highlights: [] });
  useBookmarkStore.setState({ bookmarks: [], labels: {} });
  useToastStore.setState({ toast: null });
  useQuranReaderStore.setState({ tajweedColours: true, pageTone: PageTone.NEDAA });
  mockData.tajweed = false;
});

afterEach(async () => {
  jest.restoreAllMocks();
  await act(() => i18n.changeLanguage(AppLocale.EN));
});

describe("EngineAyahSheet", () => {
  it("opens at half the screen's height", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    const first = modalProps.mock.lastCall?.[0].snapPoints?.[0];
    expect(first).toBe(Dimensions.get("window").height / 2);
  });

  it("lets a quick tap through to the page while the sheet closes", async () => {
    holdSheetsLeaving(true);
    try {
      await renderSheet({ surah: 2, ayah: 255, word: null });
      const scrim = () =>
        screen.getByTestId(ACTIONSHEET_PART.SCRIM, { includeHiddenElements: true });
      expect(scrim().props.pointerEvents).toBe("auto");
      await act(() => fireEvent.press(scrim()));
      expect(scrim().props.pointerEvents).toBe("none");
    } finally {
      holdSheetsLeaving(false);
    }
  });

  it("heads the sheet with the surah and the ayah, and the pressed word", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: WORD });
    expect(
      await screen.findByText(
        t("quran.ayahSheet.title", { surah: localizedSurahName(2), ayah: "255" })
      )
    ).toBeOnTheScreen();
    expect(await screen.findByText(`${t("quran.ayahSheet.wordLabel")} ${WORD}`)).toBeOnTheScreen();
  });

  it("orders quick actions, highlight, then listen and study rows", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(3));
    await renderSheet({ surah: 7, ayah: 206, word: null });
    await screen.findByText(t("quran.mutashabihat.row"));
    const order = [
      t("quran.listen.playAyah"),
      t("quran.ayahSheet.bookmark"),
      t("quran.action.copy"),
      t("quran.action.share"),
      t(`quran.highlight.color.${HighlightColor.AMBER}`),
      t("quran.listen.playFromHere"),
      // The row's name ends with how many similar verses there are.
      new RegExp(`^${t("quran.mutashabihat.row")}`),
      t("quran.guide.sajda.about.title"),
    ];
    const at = positions(order);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("shows no row for what the ayah lacks", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await screen.findByText(t("quran.listen.playFromHere"));
    expect(screen.queryByText(t("quran.mutashabihat.row"))).toBeNull();
    expect(screen.queryByText(t("quran.guide.sajda.about.title"))).toBeNull();
  });

  it("copies the ayah at once when no word was pressed", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(`${TEXT}\n${localizedSurahName(2)} 255`);
    expect(screen.queryByRole("button", { name: t("quran.ayahSheet.copyWord") })).toBeNull();
  });

  it("offers the ayah or the word after a word press", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: WORD });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.copyWord") }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(WORD);
  });

  it("plays the ayah and closes", async () => {
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.playAyah") }));
    expect(mockPlays).toEqual(["ayah 2:255"]);
    expect(onClose).toHaveBeenCalled();
  });

  it("stays open and says so when playback does not start", async () => {
    mockPlayback.starts = false;
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.playAyah") }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(t("quran.ayahSheet.playFailed"))).toBeOnTheScreen();
  });

  it("closes once a failed play is tried again and starts", async () => {
    mockPlayback.starts = false;
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    const row = t("quran.listen.playFromHere");
    await userEvent.press(screen.getByRole("button", { name: row }));
    mockPlayback.starts = true;
    await userEvent.press(screen.getByRole("button", { name: row }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("says nothing of a play that a newer one replaced", async () => {
    let answerFirst: (started: boolean) => void = () => {};
    jest
      .spyOn(quranAudioPlayer, "playAyah")
      .mockReturnValueOnce(new Promise((done) => (answerFirst = done)));
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.playAyah") }));
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.playFromHere") }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => answerFirst(false));
    expect(screen.queryByText(t("quran.ayahSheet.playFailed"))).toBeNull();
  });

  it("leaves a play that ends after the sheet has gone", async () => {
    let answer: (started: boolean) => void = () => {};
    jest
      .spyOn(quranAudioPlayer, "playAyah")
      .mockReturnValueOnce(new Promise((done) => (answer = done)));
    const { onClose, unmount } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.playAyah") }));
    await unmount();
    await act(async () => answer(true));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("plays from the ayah on", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(
      await screen.findByRole("button", { name: t("quran.listen.playFromHere") })
    );
    expect(mockPlays).toEqual(["from 2:255"]);
  });

  // Each box in the row, in order, as laid out from its own style.
  const highlightBoxes = () => {
    const names = [
      ...HIGHLIGHT_COLOR_ORDER.map((c) => t(`quran.highlight.color.${c}`)),
      t("quran.ayahSheet.moreColours", { count: 3 }),
    ];
    const row = screen.getByTestId(HIGHLIGHT_PICKER.ROW);
    let x = 0;
    return within(row)
      .getAllByRole("button")
      .filter((b) => names.includes(b.props.accessibilityLabel))
      .map((b) => {
        const style = StyleSheet.flatten(b.props.style);
        const start = x + (style.marginLeft ?? style.marginHorizontal ?? style.margin ?? 0);
        const end = start + style.width;
        x = end + (style.marginRight ?? style.marginHorizontal ?? style.margin ?? 0);
        return { start, end, height: style.height };
      });
  };
  const layOutLine = (width: number) =>
    fireEvent(screen.getByTestId(HIGHLIGHT_PICKER.LINE), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 44 } },
    });

  it.each([
    ["a 393 pt phone", 361, false],
    ["a 320 pt phone", 288, false],
    ["a 320 pt phone, all colours", 288, true],
  ])("tiles its colour boxes with no overlap on %s", async (_name, line, all) => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    if (all) {
      await userEvent.press(
        screen.getByRole("button", { name: t("quran.ayahSheet.moreColours", { count: 3 }) })
      );
    }
    await layOutLine(line);
    const boxes = highlightBoxes();

    expect(boxes).toHaveLength(all ? 7 : 5);
    for (const box of boxes) {
      expect(box.height).toBe(getTokenValue("$target", "size"));
      expect(box.end - box.start).toBe(touchShare(line, boxes.length));
    }
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i].start).toBeGreaterThanOrEqual(boxes[i - 1].end);
    }
  });

  it("highlights with the page the page reader stores", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    const amber = t(`quran.highlight.color.${HighlightColor.AMBER}`);
    await userEvent.press(screen.getByRole("button", { name: amber }));
    expect(useHighlightStore.getState().highlights).toEqual([
      expect.objectContaining({ surah: 2, ayah: 255, page: DB_PAGE, color: HighlightColor.AMBER }),
    ]);
  });

  it("shows four colours and opens the rest behind +3", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    const chips = () =>
      HIGHLIGHT_COLOR_ORDER.filter((c) =>
        screen.queryByRole("button", { name: t(`quran.highlight.color.${c}`) })
      );
    expect(chips()).toHaveLength(4);
    await userEvent.press(
      screen.getByRole("button", { name: t("quran.ayahSheet.moreColours", { count: 3 }) })
    );
    expect(chips()).toHaveLength(7);
  });

  it("sets a free ribbon in one press, on the stored page, then closes", async () => {
    const { onClose } = await renderInReader({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    expect(screen.getAllByTestId(BOTTOM_SHEET_PART.CONTENT)).toHaveLength(1);
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.color.garnet"),
        value: { text: t("quran.bookmark.freeRibbon") },
      })
    );
    await closed();
    expect(useBookmarkStore.getState().bookmarks).toEqual([
      expect.objectContaining({ surah: 2, ayah: 255, page: DB_PAGE, color: BookmarkColor.GARNET }),
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
    const toast = useToastStore.getState().toast;
    expect(toast?.message).toBe(
      t("quran.bookmark.placed", { surah: localizedSurahName(2), ayah: "255" })
    );
    await act(async () => toast?.action?.onPress());
    expect(useBookmarkStore.getState().bookmarks).toEqual([]);
    expect(useToastStore.getState().toast?.message).toBe(
      t("quran.bookmark.removed", { surah: localizedSurahName(2), ayah: "255" })
    );
  });

  it("shows and says a pick's toast once, under the sheet it closed", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions");
    clearHaptics();
    const { onClose } = await renderInReader({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.color.garnet"),
        value: { text: t("quran.bookmark.freeRibbon") },
      })
    );
    await closed();
    const message = t("quran.bookmark.placed", { surah: localizedSurahName(2), ayah: "255" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(
      screen.queryAllByTestId(ACTIONSHEET_PART.LAYER, { includeHiddenElements: true })
    ).toEqual([]);
    expect(screen.getAllByTestId(TOAST_HOST_PART.FRAME)).toHaveLength(1);
    const spoken = announce.mock.calls.filter(([said]) => said.endsWith(message));
    expect(spoken).toEqual([[toastLabel(t, TOAST_KIND.SUCCESS, message), expect.anything()]]);
    expect(HAPTIC[HAPTIC_FEEDBACK.SUCCESS]).toHaveBeenCalledTimes(1);
  });

  it("heads the ribbons with their own title, the back arrow naming the ayah", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    expect(screen.getByRole("header", { name: t("quran.bookmark.title") })).toBeOnTheScreen();
    const back = screen.getByRole("button", { name: t("a11y.back") });
    const title = t("quran.ayahSheet.title", { surah: localizedSurahName(2), ayah: "255" });
    expect(within(back).getByText(title)).toBeOnTheScreen();
  });

  it("moves a ribbon from another ayah in one press, closes, and offers Undo", async () => {
    const redAtKahf = { surah: 18, ayah: 10, page: 294, color: BookmarkColor.GARNET, createdAt: 1 };
    const greenHere = {
      surah: 2,
      ayah: 255,
      page: DB_PAGE,
      color: BookmarkColor.PINE,
      createdAt: 2,
    };
    useBookmarkStore.setState({ bookmarks: [redAtKahf, greenHere] });
    const onGoTo = jest.fn();
    const { onClose } = await renderInReader({ surah: 2, ayah: 255, word: null }, onGoTo);
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.ribbonElsewhere", {
          name: isolateName(t("quran.bookmark.color.garnet")),
          surah: localizedSurahName(18),
          ayah: "10",
        }),
      })
    );
    await closed();
    expect(useBookmarkStore.getState().bookmarks).toEqual([
      expect.objectContaining({ surah: 2, ayah: 255, page: DB_PAGE, color: BookmarkColor.GARNET }),
    ]);
    expect(screen.queryByRole("button", { name: t("quran.bookmark.moveHere") })).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onGoTo).not.toHaveBeenCalled();
    const toast = useToastStore.getState().toast;
    expect(toast?.message).toBe(
      t("quran.bookmark.movedOver", {
        surah: localizedSurahName(2),
        ayah: "255",
        previous: isolateName(t("quran.bookmark.color.pine")),
      })
    );
    expect(toast?.action?.label).toBe(t("athkar.session.undo"));
    await act(async () => toast?.action?.onPress());
    expect(useBookmarkStore.getState().bookmarks).toEqual(
      expect.arrayContaining([redAtKahf, greenHere])
    );
    expect(useBookmarkStore.getState().bookmarks).toHaveLength(2);
    expect(useToastStore.getState().toast?.message).toBe(
      t("quran.bookmark.bothBack", {
        surah: localizedSurahName(18),
        ayah: "10",
        otherSurah: localizedSurahName(2),
        otherAyah: "255",
      })
    );
  });

  it("names the ribbon a free colour replaced on this ayah", async () => {
    const greenHere = {
      surah: 2,
      ayah: 255,
      page: DB_PAGE,
      color: BookmarkColor.PINE,
      createdAt: 2,
    };
    useBookmarkStore.setState({ bookmarks: [greenHere] });
    await renderInReader({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.color.garnet"),
        value: { text: t("quran.bookmark.freeRibbon") },
      })
    );
    await closed();
    const toast = useToastStore.getState().toast;
    expect(toast?.message).toBe(
      t("quran.bookmark.placedOver", {
        surah: localizedSurahName(2),
        ayah: "255",
        previous: isolateName(t("quran.bookmark.color.pine")),
      })
    );
    await act(async () => toast?.action?.onPress());
    expect(useBookmarkStore.getState().bookmarks).toEqual([greenHere]);
    expect(useToastStore.getState().toast?.message).toBe(
      t("quran.bookmark.back", { surah: localizedSurahName(2), ayah: "255" })
    );
  });

  it("holds a Latin ribbon name apart in the Arabic toast", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    const ar = i18n.getFixedT(AppLocale.AR);
    useBookmarkStore.setState({
      bookmarks: [{ surah: 2, ayah: 255, page: DB_PAGE, color: BookmarkColor.PINE, createdAt: 2 }],
      labels: { [BookmarkColor.PINE]: "Read 2" },
    });
    await renderInReader({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: ar("quran.ayahSheet.bookmark") }));
    await userEvent.press(
      screen.getByRole("button", {
        name: ar("quran.bookmark.color.garnet"),
        value: { text: ar("quran.bookmark.freeRibbon") },
      })
    );
    await closed();
    expect(useToastStore.getState().toast?.message).toBe(
      ar("quran.bookmark.placedOver", {
        surah: localizedSurahName(2),
        ayah: formatNumberToLocale("255"),
        previous: isolateName("Read 2"),
      })
    );
  });

  it("leaves a newer ribbon alone when an older pick is undone, and says so", async () => {
    const redAtKahf = { surah: 18, ayah: 10, page: 294, color: BookmarkColor.GARNET, createdAt: 1 };
    useBookmarkStore.setState({ bookmarks: [redAtKahf] });
    await renderInReader({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.ribbonElsewhere", {
          name: isolateName(t("quran.bookmark.color.garnet")),
          surah: localizedSurahName(18),
          ayah: "10",
        }),
      })
    );
    await closed();
    const undo = useToastStore.getState().toast?.action;
    // A later change takes the red ribbon on to another ayah.
    await act(async () => {
      useBookmarkStore.getState().setBookmark(3, 7, 50, BookmarkColor.GARNET);
    });
    const later = useBookmarkStore.getState().bookmarks;
    await act(async () => undo?.onPress());
    expect(useBookmarkStore.getState().bookmarks).toEqual(later);
    expect(useToastStore.getState().toast?.message).toBe(t("quran.bookmark.undoStale"));
  });

  it("takes this ayah's ribbon off in one press, with Undo", async () => {
    const redHere = {
      surah: 2,
      ayah: 255,
      page: DB_PAGE,
      color: BookmarkColor.GARNET,
      createdAt: 1,
    };
    useBookmarkStore.setState({ bookmarks: [redHere] });
    const { onClose } = await renderInReader({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.ribbonHere", {
          name: isolateName(t("quran.bookmark.color.garnet")),
        }),
      })
    );
    await closed();
    expect(useBookmarkStore.getState().bookmarks).toEqual([]);
    expect(onClose).toHaveBeenCalledTimes(1);
    const toast = useToastStore.getState().toast;
    expect(toast?.message).toBe(
      t("quran.bookmark.removed", { surah: localizedSurahName(2), ayah: "255" })
    );
    await act(async () => toast?.action?.onPress());
    expect(useBookmarkStore.getState().bookmarks).toEqual([redHere]);
    expect(useToastStore.getState().toast?.message).toBe(
      t("quran.bookmark.back", { surah: localizedSurahName(2), ayah: "255" })
    );
  });

  it("opens similar verses inside the sheet and goes to the engine page", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(2));
    const onGoTo = jest.fn();
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null }, { onGoTo });
    await userEvent.press(
      await screen.findByRole("button", { name: new RegExp(`^${t("quran.mutashabihat.row")}`) })
    );
    expect(screen.getAllByTestId(BOTTOM_SHEET_PART.CONTENT)).toHaveLength(1);
    await userEvent.press(screen.getByRole("button", { name: "3:7" }));
    expect(onGoTo).toHaveBeenCalledWith({
      from: { surah: 2, ayah: 255 },
      to: { surah: 3, ayah: 7 },
      page: getEnginePageIndex().pageOf(3, 7),
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("counts the rules of a coloured ayah and lists them in the page's colours", async () => {
    mockData.tajweed = true;
    await renderSheet({ surah: 38, ayah: 43, word: null });
    // Seven families, each with its own rule card.
    const row = await screen.findByRole("button", {
      name: new RegExp(`^${t("quran.tajweed.row")}.*7`),
    });
    expect(positions([new RegExp(`^${t("quran.tajweed.row")}`)])[0]).toBeGreaterThan(
      positions([t("quran.listen.playFromHere")])[0]
    );

    await userEvent.press(row);

    expect(screen.getByTestId("sub-view")).toHaveTextContent(AyahSubViewKind.TAJWEED);
    const palette = tajweedPaletteFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });
    expect(screen.getByTestId("sub-view-tajweed")).toHaveTextContent(
      new RegExp(`^${palette[TAJWEED_FAMILY.LIGHT_BLUE]} ${palette[TAJWEED_FAMILY.RED]}`)
    );
    // Word 3 is the one word of the gold rule.
    expect(screen.getByTestId("sub-view-words")).toHaveTextContent("أَهۡلَهُۥ");
  });

  it("shows no tajweed row while the page is drawn in one ink", async () => {
    mockData.tajweed = true;
    useQuranReaderStore.setState({ tajweedColours: false });
    await renderSheet({ surah: 38, ayah: 43, word: null });
    await screen.findByText(t("quran.listen.playFromHere"));

    expect(screen.queryByText(t("quran.tajweed.row"))).toBeNull();
  });

  it("shows no tajweed row for installed pages without a tajweed set", async () => {
    await renderSheet({ surah: 38, ayah: 43, word: null });
    await screen.findByText(t("quran.listen.playFromHere"));

    expect(screen.queryByText(t("quran.tajweed.row"))).toBeNull();
  });

  // Opens Share's choice, then takes one of its two ways.
  const shareAs = async (key: string) => {
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.share") }));
    await userEvent.press(screen.getByRole("button", { name: t(key) }));
  };
  const shareButton = () => screen.getByTestId("ayah-action-share");

  it("opens the ayah card from Image, since the engine keeps no page images", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await shareAs("quran.action.shareImage");
    // The open sheet is modal, so its sibling reads as hidden in the tree.
    expect(screen.getByTestId("share-sheet", { includeHiddenElements: true })).toHaveTextContent(
      "image false"
    );
  });

  it("shares the ayah as text, then stays open with the choice closed", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await shareAs("quran.share.styleText");

    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0]).toEqual({ message: expect.stringContaining(TEXT) });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: t("quran.share.styleText") })).toBeNull();
    expect(shareButton()).not.toBeExpanded();
    expect(shareButton()).toHaveTextContent(t("quran.action.shared"));
    expect(say).toHaveBeenCalledWith(t("quran.action.shared"));
    expect(screen.queryByTestId("share-sheet", { includeHiddenElements: true })).toBeNull();
  });

  it("stays open with the choice closed when the reader backs out of the share", async () => {
    jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await shareAs("quran.share.styleText");

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: t("quran.share.styleText") })).toBeNull();
    expect(shareButton()).not.toBeExpanded();
    expect(shareButton()).toHaveTextContent(t("quran.action.share"));
  });

  it("waits for quran.db before a colour, a ribbon, Copy or Share can act", async () => {
    let answer: (d: { text: string; page: number } | null) => void = () => {};
    jest.mocked(QuranContentDB.getAyah).mockReturnValue(new Promise((done) => (answer = done)));
    await renderSheet({ surah: 2, ayah: 255, word: null });
    const amber = t(`quran.highlight.color.${HighlightColor.AMBER}`);
    expect(screen.queryByRole("button", { name: amber })).toBeNull();
    for (const name of [
      t("quran.ayahSheet.bookmark"),
      t("quran.action.copy"),
      t("quran.action.share"),
    ]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    const garnet = {
      name: t("quran.bookmark.color.garnet"),
      value: { text: t("quran.bookmark.freeRibbon") },
    };
    expect(screen.queryByRole("button", garnet)).toBeNull();

    await act(async () => answer({ text: TEXT, page: DB_PAGE }));
    await userEvent.press(screen.getByRole("button", { name: amber }));
    expect(useHighlightStore.getState().highlights).toEqual([
      expect.objectContaining({ surah: 2, ayah: 255, page: DB_PAGE, color: HighlightColor.AMBER }),
    ]);
    expect(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") })).toBeEnabled();
  });

  it("says that it copied", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    expect(say).toHaveBeenCalledWith(t("quran.action.copied"));
  });

  it("neither shows nor says Copied when the clipboard refuses", async () => {
    jest.mocked(Clipboard.setStringAsync).mockResolvedValueOnce(false);
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    expect(Clipboard.setStringAsync).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: t("quran.action.copied") })).toBeNull();
    expect(say).not.toHaveBeenCalledWith(t("quran.action.copied"));
  });

  it("says when quran.db cannot be read, and stays usable", async () => {
    jest.mocked(QuranContentDB.getAyah).mockRejectedValue(new Error("no db"));
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockRejectedValue(new Error("no db"));
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    expect(screen.getByText(t("quran.db.error"))).toBeOnTheScreen();
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.playAyah") }));
    expect(mockPlays).toEqual(["ayah 2:255"]);
  });

  it("says the same when quran.db has no row for the ayah", async () => {
    jest.mocked(QuranContentDB.getAyah).mockResolvedValue(null);
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    expect(screen.getByText(t("quran.db.error"))).toBeOnTheScreen();
  });

  it("reads quran.db again from Try again", async () => {
    jest.mocked(QuranContentDB.getAyah).mockRejectedValueOnce(new Error("busy"));
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.db.retry") }));
    await settle();
    expect(QuranContentDB.getAyah).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(t("quran.db.error"))).toBeNull();
  });

  it("keeps the sheet open when the engine has no page for the ayah", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(2));
    const onGoTo = jest.fn();
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null }, { onGoTo });
    await userEvent.press(
      await screen.findByRole("button", { name: new RegExp(`^${t("quran.mutashabihat.row")}`) })
    );
    await userEvent.press(screen.getByRole("button", { name: "no such ayah" }));
    expect(onGoTo).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves the drag to a sub-view's header, which goes back", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(2));
    const sheetDrags = () => modalProps.mock.lastCall?.[0].enablePanDownToClose;
    await renderSheet({ surah: 2, ayah: 255, word: null });
    expect(sheetDrags()).toBe(true);
    await userEvent.press(
      await screen.findByRole("button", { name: new RegExp(`^${t("quran.mutashabihat.row")}`) })
    );
    expect(sheetDrags()).toBe(false);
  });

  it("gives a sub-view its own frame, outside the actions' scroll", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(2));
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(
      await screen.findByRole("button", { name: new RegExp(`^${t("quran.mutashabihat.row")}`) })
    );
    expect(screen.queryByTestId(ACTIONSHEET_PART.BODY)).toBeNull();
    const frame = screen.getByTestId(ACTIONSHEET_PART.FRAME);
    expect(within(frame).getByTestId("sub-view")).toBeOnTheScreen();
  });

  it("draws its listen and study rows as rows of their group", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(2));
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    for (const name of [t("quran.listen.playFromHere"), t("quran.mutashabihat.row")]) {
      const row = screen.getByRole("button", { name: new RegExp(`^${name}`) });
      expect(StyleSheet.flatten(row.props.style).backgroundColor).toBe("transparent");
    }
  });

  it("tells how to take a colour off once the ayah has one", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    const hint = t("quran.ayahSheet.removeHighlightHint");
    expect(screen.queryByText(hint)).toBeNull();
    const amber = t(`quran.highlight.color.${HighlightColor.AMBER}`);
    await userEvent.press(screen.getByRole("button", { name: amber }));
    expect(screen.getByText(hint)).toBeOnTheScreen();
    await userEvent.press(screen.getByRole("button", { name: amber }));
    expect(useHighlightStore.getState().highlights).toEqual([]);
    expect(screen.queryByText(hint)).toBeNull();
  });
});

describe("EngineAyahSheet in the Full view", () => {
  it.each([
    [AppMode.DARK, QuranTheme.LIGHT],
    [AppMode.LIGHT, QuranTheme.NEDAA_DARK],
  ] as const)(
    "draws the sheet handle and surface in app theme %s on paper %s",
    async function (phone, page) {
      const { unmount } = await renderSheet({ surah: 2, ayah: 255, word: null }, { phone, page });
      await settle();
      const sheet = modalProps.mock.lastCall?.[0];
      const Handle = sheet?.handleComponent;
      const Background = sheet?.backgroundComponent;
      const Container = sheet?.containerComponent;
      if (!sheet || !Handle || !Background || !Container) {
        throw new Error("the sheet is missing its container, handle or surface");
      }
      await act(async function () {
        unmount();
      });
      // gorhom's portal host sits at the app's root, in the phone's theme.
      await renderWithTheme(
        <Container>
          <Handle />
          <Background style={sheet.backgroundStyle} />
        </Container>,
        { theme: phone }
      );
      const theme = config.themes[phone];
      const hidden = { includeHiddenElements: true };
      const grabber = screen.getByTestId(ACTIONSHEET_PART.GRABBER, hidden);
      expect(StyleSheet.flatten(grabber.props.style).backgroundColor).toBe(theme.handle.val);
      const surface = screen.getByTestId(SHEET_CHROME_PART.BACKGROUND, hidden);
      expect(StyleSheet.flatten(surface.props.style).backgroundColor).toBe(theme.raised.val);
    }
  );

  it("uses the app theme for the surface and text", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null }, { phone: AppMode.DARK });
    await settle();
    const dark = config.themes[AppMode.DARK];
    // The surface is hidden from assistive tech, so the query includes it.
    const surface = screen.getByTestId(SHEET_CHROME_PART.BACKGROUND, {
      includeHiddenElements: true,
    });
    expect(StyleSheet.flatten(surface.props.style).backgroundColor).toBe(dark.raised.val);
    const row = screen.getByText(t("quran.listen.playFromHere"));
    expect(StyleSheet.flatten(row.props.style).color).toBe(dark.fg.val);
  });

  it("draws its rows in the app theme", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null }, { phone: AppMode.DARK });
    await settle();
    const row = screen.getByText(t("quran.listen.playFromHere"));
    expect(StyleSheet.flatten(row.props.style).color).toBe(config.themes[AppMode.DARK].fg.val);
  });
});

describe("EngineAyahSheet in the Simple view", () => {
  const SIMPLE = { view: ReaderView.SIMPLE };
  const MORE = () => t("quran.ayahSheet.more");

  it("draws the rows in the app theme", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null }, { ...SIMPLE, phone: AppMode.DARK });
    await settle();
    const row = screen.getByText(t("quran.listen.playFromHere"));
    expect(StyleSheet.flatten(row.props.style).color).toBe(config.themes[AppMode.DARK].fg.val);
  });

  it("offers four large rows, then the way to the rest", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: WORD }, SIMPLE);
    await settle();
    const order = [
      t("quran.listen.playFromHere"),
      t("quran.ayahSheet.bookmark"),
      t("quran.action.copy"),
      t("quran.action.share"),
      MORE(),
    ];
    // The scrim's own button closes the sheet; the rest are the sheet's.
    const scrim = screen.queryAllByRole("button", { name: t("a11y.dismiss") }).length;
    expect(screen.getAllByRole("button")).toHaveLength(order.length + scrim);
    const at = positions(order);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(screen.queryByText(`${t("quran.ayahSheet.wordLabel")} ${WORD}`)).toBeNull();
  });

  it("draws the four as rows of one group", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null }, SIMPLE);
    await settle();
    const rows = [t("quran.listen.playFromHere"), t("quran.action.share")];
    for (const name of rows) {
      const row = screen.getByRole("button", { name });
      expect(StyleSheet.flatten(row.props.style).backgroundColor).toBe("transparent");
    }
  });

  it("plays from the ayah on and closes", async () => {
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null }, SIMPLE);
    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.playFromHere") }));
    expect(mockPlays).toEqual(["from 2:255"]);
    expect(onClose).toHaveBeenCalled();
  });

  it("copies the ayah at once, even after a word press, and says so", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderSheet({ surah: 2, ayah: 255, word: WORD }, SIMPLE);
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(`${TEXT}\n${localizedSurahName(2)} 255`);
    expect(screen.getByRole("button", { name: t("quran.action.copied") })).toBeOnTheScreen();
    expect(say).toHaveBeenCalledWith(t("quran.action.copied"));
  });

  it("sets a ribbon in the same sheet and comes back to the four rows", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null }, SIMPLE);
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    expect(screen.getAllByTestId(BOTTOM_SHEET_PART.CONTENT)).toHaveLength(1);
    const garnet = {
      name: t("quran.bookmark.color.garnet"),
      value: { text: t("quran.bookmark.freeRibbon") },
    };
    expect(screen.getByRole("button", garnet)).toBeOnTheScreen();
    await userEvent.press(screen.getByRole("button", { name: t("a11y.back") }));
    expect(screen.getByRole("button", { name: MORE() })).toBeOnTheScreen();
  });

  it("opens the share sheet from Image", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null }, SIMPLE);
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.share") }));
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.shareImage") }));
    expect(screen.getByTestId("share-sheet", { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it("waits for quran.db before Bookmark, Copy or Share can act", async () => {
    jest.mocked(QuranContentDB.getAyah).mockReturnValue(new Promise(() => {}));
    await renderSheet({ surah: 2, ayah: 255, word: null }, SIMPLE);
    const waiting = [
      t("quran.ayahSheet.bookmark"),
      t("quran.action.copy"),
      t("quran.action.share"),
    ];
    for (const name of waiting) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: t("quran.listen.playFromHere") })).toBeEnabled();
  });

  it("opens the full list in the same sheet from the way to the rest", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: WORD }, SIMPLE);
    await settle();
    await userEvent.press(screen.getByRole("button", { name: MORE() }));
    expect(screen.getAllByTestId(BOTTOM_SHEET_PART.CONTENT)).toHaveLength(1);
    expect(screen.getByRole("button", { name: t("quran.listen.playAyah") })).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: t(`quran.highlight.color.${HighlightColor.AMBER}`) })
    ).toBeOnTheScreen();
    expect(screen.getByText(`${t("quran.ayahSheet.wordLabel")} ${WORD}`)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: MORE() })).toBeNull();
  });
});

describe("Repeat", () => {
  const row = () => t("quran.repeat.thisAyah");

  it("repeats the ayah three times from the Listen group and closes", async () => {
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(await screen.findByRole("button", { name: row() }));
    expect(screen.getByText(t("quran.repeat.title"))).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("quran.repeat.start") }));
    expect(mockPlays).toEqual(["repeat 2:255-2:255 x1 x3"]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open and says so when the repeat does not start", async () => {
    mockPlayback.starts = false;
    const { onClose } = await renderSheet({ surah: 2, ayah: 255, word: null });
    await userEvent.press(await screen.findByRole("button", { name: row() }));
    await userEvent.press(screen.getByRole("button", { name: t("quran.repeat.start") }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(t("quran.ayahSheet.playFailed"))).toBeTruthy();
  });

  it("is not offered while the reader's reciter has only surah files", async () => {
    mockPlayback.repeats = false;
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    expect(screen.queryByRole("button", { name: row() })).toBeNull();
  });
});

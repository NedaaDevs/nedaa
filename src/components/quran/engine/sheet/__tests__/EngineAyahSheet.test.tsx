import { act, screen, userEvent, within } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { AccessibilityInfo, Dimensions, StyleSheet } from "react-native";

import EngineAyahSheet from "@/components/quran/engine/sheet/EngineAyahSheet";
import type { AyahPress } from "@/components/quran/engine/sheet/pagePress";
import { HIGHLIGHT_COLOR_ORDER } from "@/constants/Quran";
import { BookmarkColor, HighlightColor, QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { QuranContentDB } from "@/services/quran-content-db";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { useHighlightStore } from "@/stores/quranHighlights";
import { ACTIONSHEET_PART } from "@/components/ui/actionsheet";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { BOTTOM_SHEET_PART, modalProps } from "@/test-helpers/bottomSheetMock";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { resetQvpApi } from "@/test-helpers/qvpMock";
import { similarGroup } from "@/test-helpers/mutashabihat";
import { renderWithTheme } from "@/test-helpers/theme";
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
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAyah: jest.fn(), getMutashabihatGroupForAyah: jest.fn() },
}));
// What the player was asked to play, in order.
const mockPlays: string[] = [];
// Whether the player reports that playback started.
const mockPlayback = { starts: true };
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
      onGoTo,
    }: {
      kind: string;
      onGoTo: (surah: number, ayah: number, page: number) => void;
    }) => (
      <>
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

const renderSheet = async (target: AyahPress, more: { onGoTo?: (page: number) => void } = {}) => {
  const onClose = jest.fn();
  const utils = await renderWithTheme(
    <EngineAyahSheet
      target={target}
      quranTheme={QuranTheme.LIGHT}
      onClose={onClose}
      onGoTo={more.onGoTo}
    />
  );
  return { ...utils, onClose };
};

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
  jest.mocked(QuranContentDB.getAyah).mockResolvedValue({ text: TEXT, page: DB_PAGE });
  jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(null);
  useHighlightStore.setState({ highlights: [] });
  useBookmarkStore.setState({ bookmarks: [] });
});

afterEach(() => jest.restoreAllMocks());

describe("EngineAyahSheet", () => {
  it("opens at half the screen's height", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    const first = modalProps.mock.lastCall?.[0].snapPoints?.[0];
    expect(first).toBe(Dimensions.get("window").height / 2);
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

  it("sets a ribbon inside the same sheet, on the stored page", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    expect(screen.getAllByTestId(BOTTOM_SHEET_PART.CONTENT)).toHaveLength(1);
    await userEvent.press(
      screen.getByRole("button", {
        name: t("quran.bookmark.color.garnet"),
        value: { text: t("quran.bookmark.freeRibbon") },
      })
    );
    expect(useBookmarkStore.getState().bookmarks).toEqual([
      expect.objectContaining({ surah: 2, ayah: 255, page: DB_PAGE, color: BookmarkColor.GARNET }),
    ]);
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

  it("asks before moving a ribbon set elsewhere", async () => {
    useBookmarkStore.setState({
      bookmarks: [{ surah: 1, ayah: 1, page: 1, color: BookmarkColor.GARNET, createdAt: 1 }],
    });
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.ayahSheet.bookmark") }));
    const at = t("quran.bookmark.ribbonAt", { surah: localizedSurahName(1), ayah: "1" });
    await userEvent.press(screen.getByRole("button", { name: at }));
    expect(useBookmarkStore.getState().bookmarks[0].surah).toBe(1);
    await userEvent.press(screen.getByRole("button", { name: t("quran.bookmark.moveHere") }));
    expect(useBookmarkStore.getState().bookmarks).toEqual([
      expect.objectContaining({ surah: 2, ayah: 255, page: DB_PAGE, color: BookmarkColor.GARNET }),
    ]);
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
    expect(onGoTo).toHaveBeenCalledWith(getEnginePageIndex().pageOf(3, 7));
    expect(onClose).toHaveBeenCalled();
  });

  it("opens the share sheet", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.share") }));
    // The open sheet is modal, so its sibling reads as hidden in the tree.
    expect(screen.getByTestId("share-sheet", { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it("shares the text card, since the engine keeps no page images", async () => {
    await renderSheet({ surah: 2, ayah: 255, word: null });
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.share") }));
    expect(screen.getByTestId("share-sheet", { includeHiddenElements: true })).toHaveTextContent(
      "image false"
    );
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

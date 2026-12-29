import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ComponentProps } from "react";

import { BarsArrivingContext } from "@/components/quran/engine/chrome/barsArriving";
import EnginePage from "@/components/quran/engine/EnginePage";
import {
  PAGE_SCROLLS,
  inkAt,
  PageInkContext,
  type ReportInk,
} from "@/components/quran/engine/hide/pageInk";
import { PageTextSizeContext } from "@/components/quran/engine/PageTextSizeContext";
import { HideAyahsContext, type HideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
import { pageTapId } from "@/components/quran/engine/usePageTap";
import { ENGINE_BAND, ENGINE_HIGHLIGHT_MODE, RECITED_WORD_INK } from "@/constants/QuranEngine";
import { MushafVersion } from "@/enums/quran";
import {
  EnginePaper,
  EngineScheme,
  HIDE_MASK_MODE,
  PAGE_INK,
  PageSide,
  PageTone,
  RecitedWordLook,
} from "@/enums/quranReader";
import { fireTouchDown, tapPagePart, TOUCH_AT, touchTap } from "@/test-helpers/pageTap";
import { longPressPage } from "@/test-helpers/ayahPress";
import { DECORATION, engineHit, qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { toEngineColour } from "@/utils/engineColour";
import { readerDress } from "@/utils/engineDress";
import { engineThemeFor } from "@/utils/engineTheme";
import { hiddenWordColor, type HideState } from "@/utils/hideAyahs";
import { createArrival, PAGE_TAP_PART } from "@/utils/readerGestures";
import type { RecitedWord } from "@/utils/recitationFollow";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
// The ayah the reader's recitation is on; none unless a test sets it.
let mockPlaying: { surah: number; ayah: number } | null = null;
jest.mock("@/hooks/useRecitation", () => ({ useRecitation: () => mockPlaying }));
// The page view stands 120 pt down the window.
const mockPageTop = 120;
const mockMeasure = jest.fn(() =>
  Promise.resolve({ x: 0, y: mockPageTop, width: 430, height: 766 })
);
jest.mock("@/utils/measureInWindow", () => ({
  measureInWindow: () => mockMeasure(),
}));

const PAGE = 50;
const SET = { id: 3, list: [], count: 0 } as never;
const colors = engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });
const bar = hiddenWordColor(colors);

// The engine's words: 2:300 has 2 words on this page, then 2:301 has 1.
const ENGINE_WORDS = [
  { index: 0, surah: 2, ayah: 300, word: 1, text: "a" },
  { index: 1, surah: 2, ayah: 300, word: 2, text: "b" },
  { index: 2, surah: 2, ayah: 301, word: 1, text: "c" },
];
const PAGE_WORDS = ENGINE_WORDS.map(({ index, surah, ayah, word }) => ({
  index,
  surah,
  ayah,
  word,
}));

const hideWith = (state: HideState): HideAyahs => ({
  state,
  hiding: state !== null,
  shownHere: false,
  said: null,
  start: jest.fn(),
  nextWord: jest.fn(),
  nextAyah: jest.fn(),
  showAll: jest.fn(),
  setWords: jest.fn(),
  setReadFailed: jest.fn(),
  clearWords: jest.fn(),
});

const renderPage = (
  hide: HideAyahs | null,
  onTap = jest.fn(),
  renderPress?: jest.Mock,
  reportInk: ReportInk | null = null,
  head = true,
  arriving = () => false,
  recitedWord: RecitedWord | null = null,
  textSize: ComponentProps<typeof PageTextSizeContext>["value"] = null
) =>
  renderWithTheme(
    <BarsArrivingContext value={arriving}>
      <PageTextSizeContext value={textSize}>
        <PageInkContext value={reportInk}>
          <HideAyahsContext value={hide}>
            <EnginePage
              page={PAGE}
              pageUri={`file:///doc/quran/engine/v0.7.0/0${PAGE}.qvp`}
              wordsUri={`file:///doc/quran/engine/v0.7.0/0${PAGE}.words.json`}
              colors={colors}
              dress={readerDress(SET, colors.ornamentInk)}
              version={MushafVersion.V4}
              scheme={EngineScheme.LIGHT}
              tone={PageTone.NEDAA}
              box={{ w: 430, h: 766 }}
              fill={{ fillHeight: true }}
              side={PageSide.SINGLE}
              head={head}
              onTap={onTap}
              renderPress={renderPress}
              recitedWord={recitedWord}
            />
          </HideAyahsContext>
        </PageInkContext>
      </PageTextSizeContext>
    </BarsArrivingContext>
  );

const mask = () => screen.getByTestId("qvp-page-view").props.mask;
const body = pageTapId(PAGE, PAGE_TAP_PART.BODY);

beforeEach(() => {
  mockPlaying = null;
  resetQvpApi();
  mockMeasure.mockClear();
  qvpApi.words.mockResolvedValue(ENGINE_WORDS);
});

describe("EnginePage with Hide ayahs", () => {
  it("masks nothing and reads no words while not hiding", async () => {
    await renderPage(hideWith(null));
    expect(mask()).toBeNull();
    expect(qvpApi.words).not.toHaveBeenCalled();
  });

  it("draws a bar over each word from the first hidden one, in a grey of the ink", async () => {
    const hide = hideWith({ cursor: { surah: 2, ayah: 300, word: 2 } });
    await renderPage(hide);
    await waitFor(() => expect(mask()).toEqual({ from: 1, mode: HIDE_MASK_MODE, blockColor: bar }));
    expect(hide.setWords).toHaveBeenCalledWith(PAGE, PAGE_WORDS);
  });

  it("covers the page while its words are still being read", async () => {
    qvpApi.words.mockReturnValue(new Promise(() => {}));
    await renderPage(hideWith({ cursor: { surah: 2, ayah: 300, word: 2 } }));

    await waitFor(() => expect(qvpApi.words).toHaveBeenCalled());
    expect(mask()).toEqual({ from: 0, mode: HIDE_MASK_MODE, blockColor: bar });
  });

  it("reports a page whose words cannot be read as failed, and keeps it covered", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    qvpApi.words.mockRejectedValue(new Error("no words"));
    const hide = hideWith({ cursor: { surah: 2, ayah: 300, word: 2 } });
    await renderPage(hide);

    await waitFor(() => expect(hide.setReadFailed).toHaveBeenCalledWith(PAGE));
    expect(hide.setWords).not.toHaveBeenCalled();
    expect(mask()).toEqual({ from: 0, mode: HIDE_MASK_MODE, blockColor: bar });
    expect(warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining(`page ${PAGE}`));
    warn.mockRestore();
  });

  it("takes back its words when it leaves, so a remount reads again", async () => {
    const hide = hideWith({ cursor: { surah: 2, ayah: 300, word: 2 } });
    const view = await renderPage(hide);
    await waitFor(() => expect(hide.setWords).toHaveBeenCalledWith(PAGE, PAGE_WORDS));

    await view.unmount();
    expect(hide.clearWords).toHaveBeenCalledWith(PAGE);
  });

  it("shows the next word on a body tap while this page hides words", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 301, word: 1 } });
    await renderPage(hide, onTap);
    await waitFor(() => expect(mask()).not.toBeNull());

    await touchTap(body);

    expect(hide.nextWord).toHaveBeenCalledTimes(1);
    expect(onTap).not.toHaveBeenCalled();
  });

  it("shows no word for a tap made while the bars are on their way", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 301, word: 1 } });
    await renderPage(hide, onTap, undefined, null, true, () => true);
    await waitFor(() => expect(mask()).not.toBeNull());

    await touchTap(body);

    expect(hide.nextWord).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
  });

  // The bars show on a lift stamped TOUCH_AT and are laid out at once.
  const BARS_BOUND_MS = 200;
  const shownAndLaidOut = () => {
    const arrival = createArrival(BARS_BOUND_MS);
    arrival.start(TOUCH_AT);
    arrival.land();
    return arrival;
  };

  it("goes by a touch's own stamp to show a word, the bars laid out or not", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 301, word: 1 } });
    const arrival = shownAndLaidOut();
    await renderPage(hide, onTap, undefined, null, true, arrival.meantForBars);
    await waitFor(() => expect(mask()).not.toBeNull());

    await touchTap(body, { at: TOUCH_AT + 80 });
    expect(hide.nextWord).not.toHaveBeenCalled();

    // Shown again, the bars wait for their layout as a late touch lands.
    arrival.start(TOUCH_AT);
    await touchTap(body, { at: TOUCH_AT + 250 });
    expect(hide.nextWord).toHaveBeenCalledTimes(1);
    expect(onTap).not.toHaveBeenCalled();
    arrival.end();
  });

  it("goes by its touch's own stamp to open a long-press", async () => {
    const renderPress = jest.fn((_press: unknown) => null);
    const arrival = shownAndLaidOut();
    await renderPage(null, jest.fn(), renderPress, null, true, arrival.meantForBars);
    qvpApi.hitTestView.mockResolvedValue(
      engineHit({ word: 0, wordKey: "2:300:1", ayahKey: "2:300" })
    );

    await act(() => fireTouchDown(body, TOUCH_AT + 80));
    await longPressPage(PAGE);
    await act(async () => {});
    expect(renderPress.mock.calls.at(-1)?.[0] ?? null).toBeNull();

    // Shown again, the bars wait for their layout as a late press lands.
    arrival.start(TOUCH_AT);
    await act(() => fireTouchDown(body, TOUCH_AT + 250));
    await longPressPage(PAGE);
    await waitFor(() =>
      expect(renderPress.mock.calls.at(-1)?.[0]).toMatchObject({ surah: 2, ayah: 300 })
    );
    arrival.end();
  });

  it("leaves the margins' taps to the bars while hiding", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 300, word: 1 } });
    await renderPage(hide, onTap);
    await waitFor(() => expect(mask()).not.toBeNull());

    await tapPagePart(PAGE, PAGE_TAP_PART.FOOT);

    expect(onTap).toHaveBeenCalledTimes(1);
    expect(hide.nextWord).not.toHaveBeenCalled();
  });

  it("hands a body tap to the bars once every word on the page shows", async () => {
    const onTap = jest.fn();
    const hide = hideWith({ cursor: { surah: 2, ayah: 302, word: 1 } });
    await renderPage(hide, onTap);
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());

    await touchTap(body);

    expect(mask()).toBeNull();
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(hide.nextWord).not.toHaveBeenCalled();
  });

  describe("a long-press while hiding", () => {
    // 2:300 is half shown from 2:300:2; from 2:301:1, all of 2:300 shows.
    const HALF = { surah: 2, ayah: 300, word: 2 };
    const WHOLE = { surah: 2, ayah: 301, word: 1 };
    const pressWith = async (cursor: typeof HALF, hit: Parameters<typeof engineHit>[0]) => {
      const renderPress = jest.fn((_press: unknown) => null);
      const hide = hideWith({ cursor });
      await renderPage(hide, jest.fn(), renderPress);
      await waitFor(() => expect(hide.setWords).toHaveBeenCalled());
      qvpApi.hitTestView.mockResolvedValue(engineHit(hit));
      await longPressPage(PAGE);
      return renderPress.mock.calls.at(-1)?.[0] ?? null;
    };
    const onWord = (word: number, wordKey: string, ayahKey = "2:300") => ({
      word,
      wordKey,
      ayahKey,
    });
    // An end mark names its ayah only through the decoration it lands on.
    const onMark = () => {
      qvpApi.decorations.mockResolvedValue([
        { index: 9, decoration: DECORATION.AYAH_MARK, surah: 2, ayah: 300 },
      ]);
      return { word: -1, wordKey: null, ayahKey: null, decoration: 9, isExact: false };
    };
    // 2:301's one word here shows; the cursor waits on the word after it.
    const PAST_LAST = { surah: 2, ayah: 301, word: 2 };

    it("opens nothing on a hidden word, so the sheet never shows it", async () => {
      expect(await pressWith(HALF, onWord(1, "2:300:2"))).toBeNull();
    });

    it("opens nothing on a shown word of an ayah still partly hidden", async () => {
      expect(await pressWith(HALF, onWord(0, "2:300:1"))).toBeNull();
    });

    it("opens nothing on the end mark of an ayah still hidden", async () => {
      expect(await pressWith(HALF, onMark())).toBeNull();
    });

    it("opens an ayah once all of it shows, from a word or its end mark", async () => {
      expect(await pressWith(WHOLE, onWord(0, "2:300:1"))).toMatchObject({ surah: 2, ayah: 300 });
      expect(await pressWith(WHOLE, onMark())).toMatchObject({ surah: 2, ayah: 300 });
    });

    it("opens the page's last ayah once its last word shows", async () => {
      qvpApi.decorations.mockResolvedValue([
        { index: 9, decoration: DECORATION.AYAH_MARK, surah: 2, ayah: 301 },
      ]);
      expect(await pressWith(PAST_LAST, onWord(2, "2:301:1", "2:301"))).toMatchObject({
        surah: 2,
        ayah: 301,
      });
    });

    it("keeps an ayah that runs on to the next page shut while its rest hides", async () => {
      expect(await pressWith(PAST_LAST, onWord(2, "2:301:1", "2:301"))).toBeNull();
    });
  });

  it("reports its last line's lowest ink in window points, marks included", async () => {
    const report = jest.fn();
    qvpApi.lines.mockResolvedValue([
      { isHeader: false, nWords: 1, firstWord: 0 },
      { isHeader: false, nWords: 2, firstWord: 1 },
    ]);
    // The second word's kasra hangs below the line's other ink.
    const bottoms = [600, 700, 712];
    qvpApi.wordBoundsView.mockImplementation(async (word = 0) => ({
      x0: 0,
      y0: bottoms[word] - 40,
      x1: 10,
      y1: bottoms[word],
    }));
    const view = await renderPage(hideWith(null), jest.fn(), undefined, report);
    await waitFor(() => expect(report).toHaveBeenLastCalledWith(PAGE, inkAt(mockPageTop + 712)));

    await view.unmount();
    expect(report).toHaveBeenLastCalledWith(PAGE, null);
  });

  it("adds no ink measured after its page left", async () => {
    const report = jest.fn();
    qvpApi.lines.mockResolvedValue([{ isHeader: false, nWords: 1, firstWord: 0 }]);
    qvpApi.wordBoundsView.mockResolvedValue({ x0: 0, y0: 560, x1: 10, y1: 600 });
    let place = (_box: { x: number; y: number; width: number; height: number }) => {};
    mockMeasure.mockImplementationOnce(() => new Promise((resolve) => (place = resolve)));
    const view = await renderPage(hideWith(null), jest.fn(), undefined, report);
    await waitFor(() => expect(mockMeasure).toHaveBeenCalled());

    await view.unmount();
    await act(async () => place({ x: 0, y: mockPageTop, width: 430, height: 766 }));
    expect(report).toHaveBeenLastCalledWith(PAGE, null);
    expect(report).not.toHaveBeenCalledWith(PAGE, expect.objectContaining({ kind: PAGE_INK.INK }));
  });

  it("keeps a newer finding of no ink over an older measure that lands after it", async () => {
    const report = jest.fn();
    qvpApi.lines.mockResolvedValue([{ isHeader: false, nWords: 1, firstWord: 0 }]);
    qvpApi.wordBoundsView.mockResolvedValue({ x0: 0, y0: 560, x1: 10, y1: 600 });
    let place = (_box: { x: number; y: number; width: number; height: number }) => {};
    mockMeasure.mockImplementationOnce(() => new Promise((resolve) => (place = resolve)));
    await renderPage(hideWith(null), jest.fn(), undefined, report);
    await waitFor(() => expect(mockMeasure).toHaveBeenCalled());

    // A new size reads the page again, and finds no line with ink.
    qvpApi.lines.mockResolvedValue([]);
    await fireEvent(screen.getByTestId("qvp-page-view"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 430, height: 700 } },
    });
    await waitFor(() => expect(report).toHaveBeenLastCalledWith(PAGE, null));
    await act(async () => place({ x: 0, y: mockPageTop, width: 430, height: 766 }));

    expect(report).toHaveBeenLastCalledWith(PAGE, null);
  });

  it("reports a page that scrolls, not its ink", async () => {
    const report = jest.fn();
    await renderPage(hideWith(null), jest.fn(), undefined, report, false);
    await waitFor(() => expect(report).toHaveBeenCalledWith(PAGE, PAGE_SCROLLS));
    await waitFor(() => expect(qvpApi.lines).toHaveBeenCalled());
    expect(report).not.toHaveBeenCalledWith(PAGE, expect.objectContaining({ kind: PAGE_INK.INK }));
  });
});

describe("EnginePage at a larger text size", () => {
  it("reports that it scrolls, not its ink", async () => {
    const report = jest.fn();
    qvpApi.lines.mockResolvedValue([{ isHeader: false, nWords: 1, firstWord: 0 }]);
    qvpApi.wordBoundsView.mockResolvedValue({ x0: 0, y0: 560, x1: 10, y1: 600 });
    await renderPage(hideWith(null), jest.fn(), undefined, report, true, () => false, null, {
      step: 1,
      touch: jest.fn(),
      report: jest.fn(),
      anchorOn: () => null,
      dropAnchor: jest.fn(),
    });
    await waitFor(() => expect(report).toHaveBeenCalledWith(PAGE, PAGE_SCROLLS));
    await waitFor(() => expect(qvpApi.lines).toHaveBeenCalled());
    expect(report).not.toHaveBeenCalledWith(PAGE, expect.objectContaining({ kind: PAGE_INK.INK }));
  });
});

describe("EnginePage following a recitation while hiding", () => {
  // The fixture's page 50 opens on 3:1: its words 1 and 2, then 3:2's first.
  const RECITED_WORDS = [
    { index: 0, surah: 3, ayah: 1, word: 1, ayahKey: "3:1", text: "a" },
    { index: 1, surah: 3, ayah: 1, word: 2, ayahKey: "3:1", text: "b" },
    { index: 2, surah: 3, ayah: 2, word: 1, ayahKey: "3:2", text: "c" },
  ];
  const recitation = () =>
    (
      screen.getByTestId("qvp-page-view").props.highlights as { id: string; target: unknown }[]
    ).find((h) => h.id.startsWith(ENGINE_BAND.RECITATION));
  const recitedAt = (index: number): RecitedWord => ({ ayah: { surah: 3, ayah: 1 }, index });
  const hidingFrom = (word: number) => hideWith({ cursor: { surah: 3, ayah: 1, word } });

  beforeEach(() => {
    qvpApi.words.mockResolvedValue(RECITED_WORDS);
    // The store's own start, so the default test reads the default.
    useQuranReaderStore.setState(useQuranReaderStore.getInitialState());
  });

  it("marks a recited word that shows", async () => {
    await renderPage(hidingFrom(2), jest.fn(), undefined, null, true, undefined, recitedAt(1));
    await waitFor(() => expect(recitation()?.target).toBe("3:1:1"));
  });

  it("marks a visible last word when a surplus timing points to it", async () => {
    await renderPage(hidingFrom(3), jest.fn(), undefined, null, true, undefined, recitedAt(3));
    await waitFor(() => expect(recitation()?.target).toBe("3:1:2"));
  });

  it("suppresses a surplus timing when the last word is hidden", async () => {
    await renderPage(hidingFrom(2), jest.fn(), undefined, null, true, undefined, recitedAt(3));
    await waitFor(() => expect(mask()).toMatchObject({ from: 1, mode: HIDE_MASK_MODE }));
    expect(recitation()).toBeUndefined();
  });

  it("marks the recited verse once all of it shows", async () => {
    mockPlaying = { surah: 3, ayah: 1 };
    await renderPage(hideWith({ cursor: { surah: 3, ayah: 2, word: 1 } }));
    await waitFor(() => expect(mask()).toMatchObject({ from: 2, mode: HIDE_MASK_MODE }));
    expect(recitation()?.target).toBe("3:1");
  });

  it("marks no recited verse while bars cover any of it", async () => {
    mockPlaying = { surah: 3, ayah: 1 };
    await renderPage(hidingFrom(2));
    await waitFor(() => expect(mask()).toMatchObject({ from: 1, mode: HIDE_MASK_MODE }));
    expect(recitation()).toBeUndefined();
  });

  it.each(Object.values(RecitedWordLook))(
    "marks no recited word under a bar, and the bar stays, for %s",
    async (look) => {
      useQuranReaderStore.setState({ recitedWordLook: look });
      await renderPage(hidingFrom(2), jest.fn(), undefined, null, true, undefined, recitedAt(2));
      await waitFor(() => expect(mask()).toMatchObject({ from: 1, mode: HIDE_MASK_MODE }));
      expect(recitation()).toBeUndefined();
    }
  );

  it("colours a recited word that shows in the paper's ink when the reader picks it", async () => {
    useQuranReaderStore.setState({ recitedWordLook: RecitedWordLook.COLOURED });
    await renderPage(hidingFrom(2), jest.fn(), undefined, null, true, undefined, recitedAt(1));
    await waitFor(() => expect(recitation()?.target).toBe("3:1:1"));
    expect(recitation()).toMatchObject({
      style: {
        mode: ENGINE_HIGHLIGHT_MODE.INK,
        ink: toEngineColour(RECITED_WORD_INK[EnginePaper.NEDAA]),
      },
    });
  });

  it("marks a recited word with today's band by default", async () => {
    await renderPage(hidingFrom(2), jest.fn(), undefined, null, true, undefined, recitedAt(1));
    await waitFor(() => expect(recitation()?.target).toBe("3:1:1"));
    expect(recitation()).toMatchObject({ style: { mode: ENGINE_HIGHLIGHT_MODE.BAND } });
    expect(recitation()).not.toHaveProperty("style.ink");
  });
});

describe("EnginePage marking the ayah a jump landed on while hiding", () => {
  // The fixture's page 50 opens on 3:1: its words 1 and 2, then 3:2's first.
  const WORDS = [
    { index: 0, surah: 3, ayah: 1, word: 1, ayahKey: "3:1", text: "a" },
    { index: 1, surah: 3, ayah: 1, word: 2, ayahKey: "3:1", text: "b" },
    { index: 2, surah: 3, ayah: 2, word: 1, ayahKey: "3:2", text: "c" },
  ];
  const landing = () =>
    (
      screen.getByTestId("qvp-page-view").props.highlights as { id: string; target: unknown }[]
    ).find((h) => h.id === ENGINE_BAND.LANDING);

  beforeEach(() => {
    qvpApi.words.mockResolvedValue(WORDS);
    useQuranStore.setState({ flashAyah: { surah: 3, ayah: 1 } });
  });
  afterEach(() => useQuranStore.setState({ flashAyah: null }));

  it("marks the ayah once all of it shows", async () => {
    await renderPage(hideWith({ cursor: { surah: 3, ayah: 2, word: 1 } }));
    await waitFor(() => expect(mask()).toMatchObject({ from: 2, mode: HIDE_MASK_MODE }));
    expect(landing()?.target).toBe("3:1");
  });

  it("marks no ayah while bars cover any of it", async () => {
    await renderPage(hideWith({ cursor: { surah: 3, ayah: 1, word: 2 } }));
    await waitFor(() => expect(mask()).toMatchObject({ from: 1, mode: HIDE_MASK_MODE }));
    expect(landing()).toBeUndefined();
  });
});

import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import EnginePage, {
  ENGINE_PAGE_READER,
  ENGINE_PAGE_TURNER,
} from "@/components/quran/engine/EnginePage";
import {
  ACTIVATE,
  AYAH_ELEMENTS,
  SHOW_NEXT_WORD,
} from "@/components/quran/engine/EngineAyahElements";
import { HideAyahsContext, type HideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
import { PAGE_PRESS } from "@/components/quran/engine/sheet/pagePress";
import { AYAH_ACTION } from "@/constants/QuranEngine";
import { MushafVersion } from "@/enums/quran";
import { EngineScheme, PageSide, PageTone } from "@/enums/quranReader";
import { EngineData } from "@/services/quran-engine/engineData";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { AYAH_ELEMENT_KIND, ayahElementId } from "@/utils/ayahElements";
import { readerDress } from "@/utils/engineDress";
import type { HideState } from "@/utils/hideAyahs";
import { engineThemeFor } from "@/utils/engineTheme";
import { PAGE_A11Y_PART, pageA11yId, pageA11yOrder } from "@/utils/pageA11yOrder";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default
);

let mockScreenReader = true;
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: () => mockScreenReader }));

const SET = { id: 3, list: [], count: 0 } as never;
const colors = engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });
const PAGE = 293;
const pageProps = (box = { w: 430, h: 766 }) => ({
  page: PAGE,
  pageUri: `file:///doc/quran/engine/v0.7.0/${PAGE}.qvp`,
  colors,
  dress: readerDress(SET, colors.ornamentInk),
  version: MushafVersion.V4,
  scheme: EngineScheme.LIGHT,
  tone: PageTone.NEDAA,
  box,
  fill: { fillHeight: true as const },
  side: PageSide.SINGLE,
});

// Page 293: Al-Kahf 110 ends it over two lines, a row for each, as the engine
// gives them; then Maryam's name, basmalah and ayah 1.
const AYAHS = [
  { surah: 19, ayah: 1, firstWord: 2, nWords: 1 },
  { surah: 18, ayah: 110, firstWord: 0, nWords: 1 },
  { surah: 18, ayah: 110, firstWord: 1, nWords: 1 },
];
const BOXES = [
  { x0: 200, y0: 10, x1: 380, y1: 40 },
  { x0: 20, y0: 50, x1: 300, y1: 80 },
  { x0: 300, y0: 260, x1: 380, y1: 290 },
];
const TEXT: Record<string, string> = { "18:110": "قل إنما أنا بشر مثلكم", "19:1": "كهيعص" };

const id = (kind: (typeof AYAH_ELEMENT_KIND)[keyof typeof AYAH_ELEMENT_KIND], s: number, a = 0) =>
  ayahElementId(PAGE, kind, s, a);

beforeEach(() => {
  resetQvpApi();
  mockScreenReader = true;
  qvpApi.ayahs.mockResolvedValue(AYAHS);
  qvpApi.surahHeadersView.mockResolvedValue([{ surah: 19, x0: 20, y0: 160, x1: 380, y1: 200 }]);
  qvpApi.wordBoundsView.mockImplementation(async (w?: number) => BOXES[w ?? 0] ?? null);
  jest.spyOn(EngineData, "spokenAyahs").mockReturnValue(new Map(Object.entries(TEXT)));
});

const elements = () => screen.getByTestId(AYAH_ELEMENTS);

describe("an engine page under a screen reader", () => {
  // The host view that carries a nativeID.
  const byNativeId = (nativeID: string) =>
    screen.container.queryAll((n) => typeof n.type === "string" && n.props.nativeID === nativeID);

  it("mounts no elements while no screen reader is on", async () => {
    mockScreenReader = false;
    await renderWithTheme(<EnginePage {...pageProps()} renderPress={() => null} />);
    await act(async () => {});
    expect(screen.queryByTestId(AYAH_ELEMENTS)).toBeNull();
    expect(qvpApi.ayahs).not.toHaveBeenCalled();
    expect(screen.getByTestId(ENGINE_PAGE_READER).props.accessible).toBe(true);
    expect(screen.getByTestId(ENGINE_PAGE_TURNER).props.accessible).toBe(false);
  });

  it("reads the page ayah by ayah in Mushaf order", async () => {
    await renderWithTheme(<EnginePage {...pageProps()} renderPress={() => null} />);
    await waitFor(() => elements());
    expect(elements().props.experimental_accessibilityOrder).toEqual([
      id(AYAH_ELEMENT_KIND.AYAH, 18, 110),
      id(AYAH_ELEMENT_KIND.SURAH, 19),
      id(AYAH_ELEMENT_KIND.BASMALAH, 19),
      id(AYAH_ELEMENT_KIND.AYAH, 19, 1),
    ]);
    // The page is no longer one element over them.
    expect(screen.getByTestId(ENGINE_PAGE_READER).props.accessible).toBe(false);
  });

  it("speaks an ayah's text and its reference, both in Arabic", async () => {
    await renderWithTheme(<EnginePage {...pageProps()} renderPress={() => null} />);
    const ayah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 18, 110));
    expect(ayah.props.accessibilityLabel).toBe("قل إنما أنا بشر مثلكم");
    expect(ayah.props.accessibilityValue).toEqual({ text: "سورة الكهف، الآية ١١٠" });
    expect(ayah.props.accessibilityLanguage).toBe("ar");
    expect(ayah.props.accessibilityHint).toBe("Opens the options of this ayah.");
    expect(EngineData.spokenAyahs).toHaveBeenCalledWith(PAGE);
    expect(qvpApi.text).not.toHaveBeenCalled();
    // Its frame holds both its lines' words.
    expect(ayah.props.style).toEqual(
      expect.arrayContaining([{ left: 20, top: 10, width: 360, height: 70 }])
    );
  });

  it("speaks the engine's text of an ayah the words file does not hold", async () => {
    jest.spyOn(EngineData, "spokenAyahs").mockReturnValue(new Map());
    qvpApi.text.mockResolvedValue("قُلْ إِنَّمَا");
    await renderWithTheme(<EnginePage {...pageProps()} renderPress={() => null} />);
    const ayah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 18, 110));
    expect(ayah.props.accessibilityLabel).toBe("قُلْ إِنَّمَا");
  });

  it("speaks the basmalah in Arabic and the surah's name as a header", async () => {
    await renderWithTheme(<EnginePage {...pageProps()} renderPress={() => null} />);
    const basmalah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.BASMALAH, 19));
    expect(basmalah.props.accessibilityLanguage).toBe("ar");
    expect(basmalah.props.accessibilityLabel).toBe("بسم الله الرحمن الرحيم");
    const name = screen.getByTestId(id(AYAH_ELEMENT_KIND.SURAH, 19));
    expect(name.props.accessibilityRole).toBe("header");
    expect(name.props.accessibilityLanguage).toBeUndefined();
  });

  it("opens an ayah's sheet when the element is activated", async () => {
    const renderPress = jest.fn(() => null);
    await renderWithTheme(<EnginePage {...pageProps()} renderPress={renderPress} />);
    const ayah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1));
    await fireEvent(ayah, "accessibilityAction", { nativeEvent: { actionName: ACTIVATE } });
    expect(renderPress).toHaveBeenLastCalledWith(
      { kind: PAGE_PRESS.AYAH, surah: 19, ayah: 1, word: null },
      expect.anything(),
      expect.any(Function)
    );
  });

  it("gives the elements no action on a page that opens no sheet", async () => {
    await renderWithTheme(<EnginePage {...pageProps()} />);
    const ayah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1));
    expect(ayah.props.accessibilityActions).toBeUndefined();
    expect(ayah.props.accessibilityHint).toBeUndefined();
  });

  it("keeps each element's action across renders of the same page", async () => {
    const { rerender } = await renderWithTheme(
      <EnginePage {...pageProps()} renderPress={() => null} />
    );
    const before = (await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1))).props;
    await rerender(<EnginePage {...pageProps()} renderPress={() => null} />);
    const after = screen.getByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1)).props;
    expect(after.onAccessibilityAction).toBe(before.onAccessibilityAction);
  });

  it("stays one element, in the ayahs' place, when its elements cannot be read", async () => {
    qvpApi.ayahs.mockRejectedValue(new Error("no index"));
    await renderWithTheme(<EnginePage {...pageProps()} head renderPress={() => null} />);
    await act(async () => {});
    expect(screen.queryByTestId(AYAH_ELEMENTS)).toBeNull();
    const reader = screen.getByTestId(ENGINE_PAGE_READER);
    expect(reader.props.accessible).toBe(true);
    expect(reader.props.nativeID).toBe(pageA11yId(PAGE, PAGE_A11Y_PART.AYAHS));
    expect(byNativeId(pageA11yId(PAGE, PAGE_A11Y_PART.AYAHS))).toHaveLength(1);
  });

  it("turns the page at its number: a swipe up is the next page", async () => {
    const onSwipe = jest.fn();
    const onTurn = jest.fn();
    await renderWithTheme(<EnginePage {...pageProps()} onSwipe={onSwipe} onTurn={onTurn} />);
    const turner = screen.getByTestId(ENGINE_PAGE_TURNER);
    expect(turner.props.accessibilityRole).toBe("adjustable");
    await fireEvent(turner, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    await fireEvent(turner, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    await fireEvent(turner, "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    await fireEvent(turner, "accessibilityAction", { nativeEvent: { actionName: "toString" } });
    expect(onTurn.mock.calls).toEqual([[1], [-1]]);
    expect(onSwipe).not.toHaveBeenCalled();
    await act(async () => {});
  });

  it("reads its head, its ayahs, then its turner, each under its own id", async () => {
    await renderWithTheme(<EnginePage {...pageProps()} head renderPress={() => null} />);
    await waitFor(() => elements());
    const [root] = byNativeId(pageA11yId(PAGE, PAGE_A11Y_PART.PAGE));
    expect(root.props.experimental_accessibilityOrder).toEqual(pageA11yOrder(PAGE, true));
    for (const part of [PAGE_A11Y_PART.HEAD, PAGE_A11Y_PART.AYAHS, PAGE_A11Y_PART.TURNER]) {
      expect(byNativeId(pageA11yId(PAGE, part))).toHaveLength(1);
    }
  });

  it("sets no order while no screen reader is on", async () => {
    mockScreenReader = false;
    await renderWithTheme(<EnginePage {...pageProps()} head />);
    await act(async () => {});
    const [root] = byNativeId(pageA11yId(PAGE, PAGE_A11Y_PART.PAGE));
    expect(root.props.experimental_accessibilityOrder).toBeUndefined();
  });

  it("reads the elements again when the page's box changes", async () => {
    const { rerender } = await renderWithTheme(<EnginePage {...pageProps()} />);
    await waitFor(() => elements());
    const reads = qvpApi.ayahs.mock.calls.length;
    await rerender(<EnginePage {...pageProps({ w: 766, h: 430 })} />);
    await waitFor(() => expect(qvpApi.ayahs.mock.calls.length).toBeGreaterThan(reads));
  });

  it("reads the elements again when the page's zoom changes", async () => {
    await renderWithTheme(<EnginePage {...pageProps()} />);
    await waitFor(() => elements());
    const reads = qvpApi.ayahs.mock.calls.length;
    const view = screen.getByTestId("qvp-page-view");
    await act(async () => view.props.onZoomChanged({ mode: "stepped", step: 1, zoom: 2 }));
    await waitFor(() => expect(qvpApi.ayahs.mock.calls.length).toBeGreaterThan(reads));
  });

  it("holds no zoom while a screen reader reads the page", async () => {
    await renderWithTheme(<EnginePage {...pageProps()} />);
    await act(async () => {});
    expect(screen.getByTestId("qvp-page-view").props.zoomEnabled).toBe(false);
  });
});

describe("an engine page under a screen reader with Hide ayahs", () => {
  // 18:110's two words, then 19:1's one.
  const WORDS = [
    { index: 0, surah: 18, ayah: 110, word: 1 },
    { index: 1, surah: 18, ayah: 110, word: 2 },
    { index: 2, surah: 19, ayah: 1, word: 1 },
  ];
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
  const hiding = (hide: HideAyahs) => (
    <HideAyahsContext value={hide}>
      <EnginePage {...pageProps()} renderPress={() => null} />
    </HideAyahsContext>
  );
  const at = (surah: number, ayah: number, word = 1) => ({ cursor: { surah, ayah, word } });

  beforeEach(() => qvpApi.words.mockResolvedValue(WORDS));

  it("speaks only a covered ayah's reference, and its text once shown", async () => {
    const hide = hideWith(at(19, 1));
    const { rerender } = await renderWithTheme(hiding(hide));
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());
    const covered = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1));
    expect(covered.props.accessibilityLabel).toBe("سورة مريم، الآية ١");
    expect(covered.props.accessibilityValue).toBeUndefined();
    expect(covered.props.accessibilityLanguage).toBe("ar");
    const shown = screen.getByTestId(id(AYAH_ELEMENT_KIND.AYAH, 18, 110));
    expect(shown.props.accessibilityLabel).toBe("قل إنما أنا بشر مثلكم");
    expect(screen.getByTestId(id(AYAH_ELEMENT_KIND.SURAH, 19)).props.accessibilityRole).toBe(
      "header"
    );

    await rerender(hiding(hideWith(null)));
    expect(screen.getByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1)).props.accessibilityLabel).toBe(
      "كهيعص"
    );
  });

  it("covers an ayah while one of its words here is hidden", async () => {
    const hide = hideWith(at(18, 110, 2));
    await renderWithTheme(hiding(hide));
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());
    const ayah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 18, 110));
    expect(ayah.props.accessibilityLabel).toBe("سورة الكهف، الآية ١١٠");
  });

  it("shows the next word from a covered ayah, and opens no sheet", async () => {
    const hide = hideWith(at(19, 1));
    const renderPress = jest.fn(() => null);
    await renderWithTheme(
      <HideAyahsContext value={hide}>
        <EnginePage {...pageProps()} renderPress={renderPress} />
      </HideAyahsContext>
    );
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());
    const ayah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1));
    expect(ayah.props.accessibilityActions).toEqual([
      { name: SHOW_NEXT_WORD, label: "Show the next word" },
    ]);
    expect(ayah.props.accessibilityHint).toBeUndefined();
    await fireEvent(ayah, "accessibilityAction", { nativeEvent: { actionName: SHOW_NEXT_WORD } });
    await fireEvent(ayah, "accessibilityAction", { nativeEvent: { actionName: ACTIVATE } });
    expect(hide.nextWord).toHaveBeenCalledTimes(1);
    expect(renderPress).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: PAGE_PRESS.AYAH }),
      expect.anything(),
      expect.anything()
    );
  });

  // 19:1's word 1 is shown here; with no end mark, its rest goes on to the
  // next page and is still hidden there.
  const split = () => hideWith(at(19, 1, 2));
  const opened = (renderPress: jest.Mock) =>
    renderPress.mock.calls.some(([p]) => (p as { kind: string }).kind === PAGE_PRESS.AYAH);

  it("offers no sheet on an ayah whose part on the next page is hidden", async () => {
    const hide = split();
    const renderPress = jest.fn(() => null);
    await renderWithTheme(
      <HideAyahsContext value={hide}>
        <EnginePage {...pageProps()} renderPress={renderPress} />
      </HideAyahsContext>
    );
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());
    const ayah = await screen.findByTestId(id(AYAH_ELEMENT_KIND.AYAH, 19, 1));
    expect(ayah.props.accessibilityLabel).toBe("كهيعص");
    expect(ayah.props.accessibilityActions).toBeUndefined();
    expect(ayah.props.accessibilityHint).toBeUndefined();
    await fireEvent(ayah, "accessibilityAction", { nativeEvent: { actionName: ACTIVATE } });
    expect(opened(renderPress)).toBe(false);
    const shown = screen.getByTestId(id(AYAH_ELEMENT_KIND.AYAH, 18, 110));
    expect(shown.props.accessibilityActions).toEqual([{ name: ACTIVATE }]);
  });

  it("keeps each element's action across renders while hiding", async () => {
    const hide = split();
    const { rerender } = await renderWithTheme(hiding(hide));
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());
    const before = screen.getByTestId(id(AYAH_ELEMENT_KIND.AYAH, 18, 110)).props;
    await rerender(hiding(hide));
    const after = screen.getByTestId(id(AYAH_ELEMENT_KIND.AYAH, 18, 110)).props;
    expect(after.onAccessibilityAction).toBe(before.onAccessibilityAction);
  });

  it("opens no sheet from the page's actions on such an ayah", async () => {
    mockScreenReader = false;
    const hide = split();
    const renderPress = jest.fn(() => null);
    await renderWithTheme(
      <HideAyahsContext value={hide}>
        <EnginePage {...pageProps()} renderPress={renderPress} />
      </HideAyahsContext>
    );
    await waitFor(() => expect(hide.setWords).toHaveBeenCalled());
    const view = screen.getByTestId(ENGINE_PAGE_READER);
    await act(async () =>
      fireEvent(view, "accessibilityAction", {
        nativeEvent: { actionName: `${AYAH_ACTION}19:1` },
      })
    );
    expect(opened(renderPress)).toBe(false);
    await act(async () =>
      fireEvent(view, "accessibilityAction", {
        nativeEvent: { actionName: `${AYAH_ACTION}18:110` },
      })
    );
    expect(opened(renderPress)).toBe(true);
  });
});

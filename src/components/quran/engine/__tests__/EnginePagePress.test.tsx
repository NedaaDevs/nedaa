import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { QvpOrnaments } from "@quran.ws/qvp-react-native";
import { act, fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useEffect } from "react";
import { Pressable, Text, type AccessibilityActionInfo } from "react-native";
import { useLongPressGesture } from "react-native-gesture-handler";

import EnginePage, { ENGINE_PAGE_READER } from "@/components/quran/engine/EnginePage";
import { PAGE_PRESS, type PagePress } from "@/components/quran/engine/sheet/pagePress";
import { AYAH_ACTION, AYAH_PRESS_MS, ENGINE_BAND, ENGINE_WORD_FORM } from "@/constants/QuranEngine";
import { HighlightColor, MushafVersion } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useHighlightStore } from "@/stores/quranHighlights";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { longPressPage } from "@/test-helpers/ayahPress";
import {
  DECORATION,
  LAYER,
  NONE,
  engineHit as hit,
  qvpApi,
  resetQvpApi,
} from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { readerDress } from "@/utils/engineDress";
import { engineThemeFor } from "@/utils/engineTheme";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";
import { playState } from "@/test-helpers/quranRecitation";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND, type QuranQueueKind } from "@/types/quran-audio";

// The real hook, watched for the duration the press is built with.
jest.mock("react-native-gesture-handler", () => {
  const actual = jest.requireActual("react-native-gesture-handler");
  return { ...actual, useLongPressGesture: jest.fn(actual.useLongPressGesture) };
});
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default
);

const AYAH = { surah: 2, ayah: 255 };
// -1 for an atlas without the ayah, which fails every band below.
const PAGE = getEnginePageIndex().pageOf(AYAH.surah, AYAH.ayah) ?? -1;
// The mocked loader's empty set: the class allows no other way to build one.
let SET: QvpOrnaments;
beforeAll(async () => {
  SET = await QvpOrnaments.load("ornaments");
});
const colors = engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });

const WORD = "ٱلرُّسُلُ";

const describePress = (press: PagePress) =>
  press.kind === PAGE_PRESS.SURAH
    ? `surah ${press.surah}`
    : `${press.surah}:${press.ayah} word ${press.word}`;

// Each close the page handed a sheet, newest last, and each sheet drawn.
const closes: (() => void)[] = [];
const sheetsDrawn = jest.fn();
const SheetProbe = () => {
  useEffect(() => sheetsDrawn(), []);
  return null;
};

// The reader's sheet, reduced to what the page hands it.
const renderPress = (press: PagePress, _theme: unknown, close: () => void) => {
  closes.push(close);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="close sheet" onPress={close}>
      <SheetProbe />
      <Text testID="press">{describePress(press)}</Text>
    </Pressable>
  );
};

type PageOptions = {
  sheet?: boolean;
  active?: boolean;
  onPressOpen?: (page: number, open: boolean) => void;
};

const pageOf = (page = PAGE, { sheet = true, active = true, onPressOpen }: PageOptions = {}) => (
  <EnginePage
    page={page}
    pageUri={`file:///doc/quran/engine/v0.7.0/${String(page).padStart(3, "0")}.qvp`}
    wordsUri={`file:///doc/quran/engine/v0.7.0/${String(page).padStart(3, "0")}.words.json`}
    colors={colors}
    dress={readerDress(SET, colors.ornamentInk)}
    version={MushafVersion.V4}
    scheme={EngineScheme.LIGHT}
    tone={PageTone.NEDAA}
    box={{ w: 430, h: 766 }}
    fill={{ fillHeight: true }}
    side="single"
    renderPress={sheet ? renderPress : undefined}
    active={active}
    onPressOpen={onPressOpen}
  />
);

const renderPage = (page = PAGE, options: PageOptions = {}) =>
  renderWithTheme(pageOf(page, options));

const t = i18n.t.bind(i18n);

// The props the engine declares on top of ViewProps, read from its source.
const declaredProps = () => {
  const root = dirname(require.resolve("@quran.ws/qvp-react-native/package.json"));
  const source = readFileSync(join(root, "src/index.tsx"), "utf8");
  const pattern = /export interface QvpPageViewProps extends ViewProps \{([\s\S]*?)\n\}/;
  const body = pattern.exec(source)?.[1];
  if (!body) throw new Error(`${pattern} no longer matches the engine's src/index.tsx`);
  let members = body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  // Drops nested `{ … }` so a callback's argument fields are not read as props.
  while (/\{[^{}]*\}/.test(members)) members = members.replace(/\{[^{}]*\}/g, "");
  // A member starts a line or follows a `;`, optional or required.
  const names = members.matchAll(/(?:^|;)\s*(\w+)\??:/gm);
  return new Set([...names].map(([, name]) => name));
};
// Layout and the test id the bridge applies to any view; children the host's.
const BASE_PROPS = new Set(["style", "onLayout", "testID", "children"]);

const longPress = (x = 120, y = 300, page = PAGE) => longPressPage(page, x, y);

const pageView = () => screen.getByTestId("qvp-page-view");
// A band the engine draws over one ayah, on the given layer.
const band = (target: string, layer: number) =>
  expect.objectContaining({ target, style: expect.objectContaining({ layer }) });

beforeEach(() => {
  closes.length = 0;
  sheetsDrawn.mockClear();
  resetQvpApi();
  qvpApi.wordForm.mockResolvedValue(WORD);
  useHighlightStore.setState({ highlights: [] });
  useQuranAudioStore.getState().resetPlayback();
});

// The player on an ayah, as the given queue plays it.
const recite = (kind: QuranQueueKind, surah = AYAH.surah, ayah = AYAH.ayah) =>
  useQuranAudioStore.setState(playState({ surah, fromAyah: ayah, kind }));

describe("EnginePage long-press", () => {
  it("turns the engine's drag-select off where a long-press opens a sheet", async () => {
    await renderPage();
    expect(screen.getByTestId("qvp-page-view").props.selectionEnabled).toBe(false);
  });

  it("keeps the engine's drag-select and asks nothing on a page with no sheet", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPage(PAGE, { sheet: false });
    expect(screen.getByTestId("qvp-page-view").props.selectionEnabled).toBe(true);
    await longPress();
    expect(qvpApi.hitTestView).not.toHaveBeenCalled();
    expect(pageView()).toHaveProp("highlights", []);
  });

  it("opens the ayah of an end mark from the mark itself", async () => {
    qvpApi.decorations.mockResolvedValue([
      { index: 9, decoration: DECORATION.AYAH_MARK, surah: 2, ayah: 255 },
    ]);
    qvpApi.hitTestView.mockResolvedValue(
      hit({ word: NONE, decoration: 9, wordKey: null, ayahKey: null })
    );
    await renderPage();
    await longPress();
    await waitFor(() => expect(screen.getByTestId("press")).toHaveTextContent("2:255 word null"));
    expect(qvpApi.wordForm).not.toHaveBeenCalled();
  });

  it("opens the latest press when an older one answers after it", async () => {
    let answerFirst: (h: unknown) => void = () => {};
    qvpApi.hitTestView
      .mockImplementationOnce(() => new Promise((done) => (answerFirst = done)))
      .mockResolvedValueOnce(hit({ ayahKey: "2:256", wordKey: "2:256:1" }));
    await renderPage();
    await longPress();
    await longPress();
    await waitFor(() => expect(screen.getByTestId("press")).toHaveTextContent(/^2:256 /));
    await act(async () => answerFirst(hit({})));
    expect(screen.getByTestId("press")).toHaveTextContent(/^2:256 /);
  });

  it("keeps a new press when the sheet it replaced reports its close", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPage();
    await longPress();
    await waitFor(() => expect(screen.getByTestId("press")).toBeTruthy());
    const firstClose = closes.at(-1);

    // The same ayah again while its sheet slides out, then that close lands.
    await longPress();
    await act(async () => firstClose?.());

    expect(screen.getByTestId("press")).toHaveTextContent(`2:255 word ${WORD}`);
  });

  it("draws a new sheet for each press, even of the same ayah", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPage();

    await longPress();
    await waitFor(() => expect(sheetsDrawn).toHaveBeenCalledTimes(1));
    await longPress();

    await waitFor(() => expect(sheetsDrawn).toHaveBeenCalledTimes(2));
  });

  it("closes the sheet of the press in hand", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPage();
    await longPress();
    await waitFor(() => expect(screen.getByTestId("press")).toBeTruthy());

    await act(async () => closes.at(-1)?.());

    expect(screen.queryByTestId("press")).toBeNull();
  });

  it("drops a press whose page was turned away before the engine answered", async () => {
    let answer: (h: unknown) => void = () => {};
    qvpApi.hitTestView.mockImplementationOnce(() => new Promise((done) => (answer = done)));
    const { rerender } = await renderPage();
    await longPress();
    await rerender(pageOf(PAGE, { active: false }));
    await act(async () => answer(hit({})));
    expect(screen.queryByTestId("press")).toBeNull();
  });

  it("bands each stored highlight on the page that prints it", async () => {
    useHighlightStore.setState({
      highlights: [
        { ...AYAH, page: 42, color: HighlightColor.TEAL, createdAt: 1 },
        { surah: 1, ayah: 1, page: 1, color: HighlightColor.RED, createdAt: 2 },
      ],
    });
    await renderPage();
    expect(pageView()).toHaveProp("highlights", [band("2:255", LAYER.HIGHLIGHT)]);
  });

  it("bands the ayah the reader's recitation is on, by the recitation's own id", async () => {
    recite(QURAN_QUEUE_KIND.FROM_HERE);
    await renderPage();
    expect(pageView()).toHaveProp("highlights", [
      expect.objectContaining({ id: ENGINE_BAND.RECITATION, target: "2:255" }),
    ]);
  });

  it("keeps the recitation's band through a pause", async () => {
    recite(QURAN_QUEUE_KIND.FROM_HERE);
    await renderPage();
    await act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PAUSED }));
    expect(pageView()).toHaveProp("highlights", [
      expect.objectContaining({ id: ENGINE_BAND.RECITATION, target: "2:255" }),
    ]);
  });

  it("bands no recitation from the Listen screen's surah player", async () => {
    recite(QURAN_QUEUE_KIND.SURAH);
    await renderPage();
    expect(pageView()).toHaveProp("highlights", []);
  });

  it("asks the engine for the ayah under the finger, in view points", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPage();
    await longPress(120, 300);
    expect(qvpApi.hitTestView).toHaveBeenCalledWith(120, 300, expect.anything());
  });

  it("bands the pressed ayah and opens its sheet with the word pressed", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPage();
    await longPress();
    await waitFor(() =>
      expect(screen.getByTestId("press")).toHaveTextContent(`2:255 word ${WORD}`)
    );
    expect(qvpApi.wordForm).toHaveBeenCalledWith(7, ENGINE_WORD_FORM.RASM_UTHMANI);
    // A press on a word reads no decoration table.
    expect(qvpApi.decorations).not.toHaveBeenCalled();
    expect(pageView()).toHaveProp("highlights", [band("2:255", LAYER.SELECTION)]);
  });

  it("tells the reader while its sheet is open, until it closes or the page goes", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    const onPressOpen = jest.fn();
    const view = await renderPage(PAGE, { onPressOpen });
    await longPress();
    await waitFor(() => expect(onPressOpen).toHaveBeenLastCalledWith(PAGE, true));
    await userEvent.press(screen.getByRole("button", { name: "close sheet" }));
    expect(onPressOpen).toHaveBeenLastCalledWith(PAGE, false);

    await longPress();
    await waitFor(() => expect(onPressOpen).toHaveBeenLastCalledWith(PAGE, true));
    await view.unmount();
    expect(onPressOpen).toHaveBeenLastCalledWith(PAGE, false);
  });

  it("holds the press for the ayah sheet's own duration", async () => {
    await renderPage();
    expect(useLongPressGesture).toHaveBeenCalledWith(
      expect.objectContaining({ minDuration: AYAH_PRESS_MS })
    );
  });

  it("hands the engine's native view only the props it declares", async () => {
    await renderPage();
    const declared = declaredProps();
    const passed = Object.keys(screen.getByTestId("qvp-page-view").props);
    expect(passed.filter((name) => !declared.has(name) && !BASE_PROPS.has(name))).toEqual([]);
  });

  it("opens each ayah of the page from a screen reader's actions", async () => {
    await renderPage();
    const view = screen.getByTestId(ENGINE_PAGE_READER);
    const onPage = getEnginePageIndex().ayahsOn(PAGE);
    expect(view.props.accessibilityActions).toHaveLength(onPage.length);
    expect(view.props.accessibilityHint).toBe(t("a11y.quran.pageAyahsHint"));
    const at = onPage.findIndex((a) => a.surah === AYAH.surah && a.ayah === AYAH.ayah);
    const action: AccessibilityActionInfo = view.props.accessibilityActions[at];
    expect(action.label).toBe(
      t("a11y.quran.ayahText", {
        surah: localizedSurahName(AYAH.surah),
        ayah: formatNumberToLocale(String(AYAH.ayah)),
      })
    );
    await act(async () =>
      fireEvent(view, "accessibilityAction", { nativeEvent: { actionName: action.name } })
    );
    expect(action.name.startsWith(AYAH_ACTION)).toBe(true);
    expect(screen.getByTestId("press")).toHaveTextContent("2:255 word null");
    expect(qvpApi.hitTestView).not.toHaveBeenCalled();
  });

  it("offers no ayah actions on a page with no sheet", async () => {
    await renderPage(PAGE, { sheet: false });
    const view = screen.getByTestId(ENGINE_PAGE_READER);
    expect(view.props.accessibilityActions).toBeUndefined();
    expect(view.props.accessibilityHint).toBeUndefined();
  });

  it("opens no word choice for a press beside the ink", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({ isExact: false }));
    await renderPage();
    await longPress();
    await waitFor(() => expect(screen.getByTestId("press")).toHaveTextContent("2:255 word null"));
    expect(qvpApi.wordForm).not.toHaveBeenCalled();
  });

  it("opens the surah card on a long-press of a surah band", async () => {
    qvpApi.decorations.mockResolvedValue([
      { index: 4, decoration: DECORATION.SURAH_NAME, surah: 3, ayah: 0 },
    ]);
    qvpApi.hitTestView.mockResolvedValue(
      hit({ word: NONE, decoration: 4, wordKey: null, ayahKey: null })
    );
    await renderPage(50);
    await longPress(120, 300, 50);
    await waitFor(() => expect(screen.getByTestId("press")).toHaveTextContent("surah 3"));
    expect(pageView()).toHaveProp("highlights", []);
  });

  it("opens the surah card from its band even beside the ayah's ink", async () => {
    qvpApi.decorations.mockResolvedValue([
      { index: 4, decoration: DECORATION.SURAH_NAME, surah: 3, ayah: 0 },
    ]);
    // A gap-aware hit on the band still names the nearest ayah.
    qvpApi.hitTestView.mockResolvedValue(hit({ decoration: 4, isExact: false }));
    await renderPage(50);
    await longPress(120, 300, 50);
    await waitFor(() => expect(screen.getByTestId("press")).toHaveTextContent("surah 3"));
  });

  it("opens nothing where the press finds no ayah", async () => {
    await renderPage();
    await longPress();
    expect(screen.queryByTestId("press")).toBeNull();
    expect(pageView()).toHaveProp("highlights", []);
  });

  it("clears the ayah's band when its sheet closes", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPage();
    await longPress();
    await userEvent.press(await screen.findByRole("button", { name: "close sheet" }));
    expect(screen.queryByTestId("press")).toBeNull();
    expect(pageView()).toHaveProp("highlights", []);
  });
});

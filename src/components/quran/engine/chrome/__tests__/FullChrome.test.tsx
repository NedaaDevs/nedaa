import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { createRef, useEffect, type ReactElement, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, type ViewInstance } from "react-native";
import { getTokenValue } from "tamagui";

import FullChrome, {
  BARS_ARRIVAL_MS,
  FULL_CHROME_PART,
} from "@/components/quran/engine/chrome/FullChrome";
import { HIDE_PILL_GUARD_MS, HIDE_PILL_PART } from "@/components/quran/engine/chrome/HidePill";
import { TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import { ENGINE_SLIDER } from "@/components/quran/engine/chrome/EnginePageSlider";
import { AutoScrollSpeed, MushafVersion, QuranTheme } from "@/enums/quran";
import { HIZB_MAX_DROP, QURAN_THEME_COLORS } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { TrayItem } from "@/enums/quranReader";
import { useHingeShift } from "@/hooks/useHingeShift";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useToastFloorStore } from "@/stores/toastFloor";
import { useScreenReader } from "@/hooks/useScreenReader";
import i18n from "@/localization/i18n";
import { spaceValue } from "@/components/ui/media";
import { refTestID } from "@/test-helpers/hostRef";
import { layOutBars } from "@/test-helpers/readerBars";
import { hostNodesIn, styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { juzForPage } from "@/utils/juz";
import { HIDE_PILL } from "@/utils/hidePill";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";
import {
  CHROME_HIDE_AFTER_MS,
  DOUBLE_TAP_GAP_MS,
  TAP_MAX_MS,
  TAP_SETTLE_MS,
} from "@/utils/readerGestures";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
const mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("@/test-helpers/safeAreaMock"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@/hooks/useHingeShift", () => ({ useHingeShift: jest.fn(() => 0) }));
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
// The reader's tab in focus, unless a test blurs it.
let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { openQuranDb: async () => ({ getAllAsync: async () => [] }) },
}));
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ open, children }: { open?: boolean; children: ReactNode }) =>
    open === false ? null : children,
}));
// Any status bar as a line of text, so a test can see one drawn.
jest.mock("react-native/Libraries/Components/StatusBar/StatusBar", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ hidden }: { hidden?: boolean }) => (
      <MockText testID="status-bar">{hidden ? "hidden" : "shown"}</MockText>
    ),
  };
});
jest.mock("@/app/quran-browse", () => {
  const { Pressable: MockPressable, Text: MockText } = jest.requireActual("react-native");
  return {
    BrowseIndex: ({ onNavigate }: { onNavigate: (page: number) => void }) => (
      <MockPressable accessibilityRole="button" onPress={() => onNavigate(50)}>
        <MockText>surah 3</MockText>
      </MockPressable>
    ),
  };
});

// A phone window whose last line's ink ends 41 pt over the inset.
const mockWindow = { x: 0, y: 0, width: 402, height: 874 };
jest.mock("@/utils/measureInWindow", () => ({
  measureInWindow: () => Promise.resolve(mockWindow),
}));
const PHONE_INSET = 34;
const INK_BOTTOM = 799;

const PAGE = 42;
const ENGINE_TAP = "engine-tap";
const QUIET_MS = 1000;
const HIDE_MS = CHROME_HIDE_AFTER_MS;
const STATUS_BAR_HEIGHT = 47;

const actions = () => ({
  onBack: jest.fn(),
  onSearch: jest.fn(),
  onShownChange: jest.fn(),
  tray: { [TrayItem.INDEX]: jest.fn(), [TrayItem.SETTINGS]: jest.fn() },
});

type Overrides = Partial<Parameters<typeof FullChrome>[0]>;

const chromeAt = (overrides: Overrides = {}) => (
  <FullChrome
    page={PAGE}
    quranTheme={QuranTheme.LIGHT}
    onTurn={jest.fn()}
    onGoTo={jest.fn()}
    actions={actions()}
    {...overrides}>
    {(onTap) => (
      <Pressable
        testID={ENGINE_TAP}
        accessibilityRole="button"
        accessibilityLabel="page"
        onPress={() => onTap()}
      />
    )}
  </FullChrome>
);

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

const renderChrome = async (overrides: Overrides = {}) => {
  const view = await renderWithTheme(chromeAt(overrides));
  await wait(QUIET_MS);
  return view;
};

/** A tap the page has judged short and still. */
const tap = () => fireEvent.press(screen.getByTestId(ENGINE_TAP));
// Taps this far apart are two taps, not one double tap.
const APART_MS = DOUBLE_TAP_GAP_MS + TAP_MAX_MS;

// The pill places itself once its frame is laid out and measured.
const layOutPill = () =>
  act(async () => {
    const { width, height } = mockWindow;
    fireEvent(screen.getByTestId(HIDE_PILL_PART.FRAME), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width, height } },
    });
  });

const shown = () => screen.queryByTestId(FULL_CHROME_PART.TOP_BAR) !== null;

const showName = () => i18n.t("a11y.quran.showControls");
const hideName = () => i18n.t("a11y.quran.hideControls");
/** The button called by its name, with no finger on the screen. */
const call = (name: string) => fireEvent(screen.getByRole("button", { name }), "accessibilityTap");

const titleName = (page = PAGE) =>
  i18n.t("a11y.quran.chromeTitle", {
    surah: localizedSurahName(2),
    juz: formatNumberToLocale(String(juzForPage(page))),
    page: formatNumberToLocale(String(page)),
  });

const pressTitle = () =>
  userEvent
    .setup({ advanceTimers: jest.advanceTimersByTime })
    .press(screen.getByRole("button", { name: titleName() }));

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(useScreenReader).mockReturnValue(false);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("FullChrome called by name", () => {
  it("shows its bars when called by name, until they are closed by name", async () => {
    await renderChrome();
    await call(showName());
    expect(shown()).toBe(true);

    await wait(CHROME_HIDE_AFTER_MS * 5);
    expect(shown()).toBe(true);

    await call(hideName());
    expect(shown()).toBe(false);
    expect(screen.getByRole("button", { name: showName() })).toBeOnTheScreen();
  });

  it("puts bars called by name away on a tap, and times the next tap's bars", async () => {
    await renderChrome();
    await call(showName());
    await wait(APART_MS);
    await tap();
    expect(shown()).toBe(false);

    await wait(APART_MS);
    await tap();
    expect(shown()).toBe(true);
    await wait(CHROME_HIDE_AFTER_MS);
    expect(shown()).toBe(false);
  });

  it("keeps bars called by name through a tap made as they arrive", async () => {
    await renderChrome();
    await call(showName());
    await tap();
    expect(shown()).toBe(true);
  });

  it("lets every touch through its named button to the page", async () => {
    await renderChrome();
    expect(screen.getByRole("button", { name: showName() }).props.pointerEvents).toBe("box-none");
  });

  it("offers a screen reader no named button, as its bars stay up", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    await renderChrome();
    expect(screen.queryByRole("button", { name: showName() })).toBeNull();
    expect(screen.queryByRole("button", { name: hideName() })).toBeNull();
  });
});

describe("FullChrome notice", () => {
  it("keeps the notice on the page with the bars hidden and shown", async () => {
    await renderChrome({
      notice: <Pressable accessibilityRole="button" accessibilityLabel="back" />,
    });
    expect(shown()).toBe(false);
    expect(screen.getByRole("button", { name: "back" })).toBeOnTheScreen();
    await tap();
    expect(shown()).toBe(true);
    expect(screen.getByRole("button", { name: "back" })).toBeOnTheScreen();
  });

  it("keeps one notice mounted while the bars come and go, so it moves rather than jumps", async () => {
    const mounted = jest.fn();
    const Notice = () => {
      useEffect(mounted, []);
      return <Pressable accessibilityRole="button" accessibilityLabel="back" />;
    };
    await renderChrome({ notice: <Notice /> });
    await tap();
    await act(() => jest.advanceTimersByTime(CHROME_HIDE_AFTER_MS));
    expect(shown()).toBe(false);
    expect(mounted).toHaveBeenCalledTimes(1);
  });
});

const gliding = () => ({
  pace: AutoScrollSpeed.MEDIUM,
  playing: true,
  disabled: false,
  onPlayingChange: jest.fn(),
  onPaceChange: jest.fn(),
});

describe("FullChrome foot", () => {
  afterEach(() => {
    mockInsets.bottom = 0;
  });

  // Nothing stays over a gliding page while the bars hide, so it runs to the
  // screen's foot; Pause waits in the tray a tap brings up.
  it("lets a gliding page run to the screen's foot with nothing over it", async () => {
    mockInsets.bottom = 34;
    await renderChrome({ autoScroll: gliding() });
    const kept = hostNodesIn(screen.root!).filter((node) => styleOf(node)?.marginBottom === 34);
    expect(kept).toHaveLength(0);
    const pause = { name: i18n.t("a11y.quran.autoScrollPause") };
    expect(screen.queryByRole("button", pause)).toBeNull();

    await tap();
    expect(screen.getByRole("button", pause)).toBeOnTheScreen();
  });

  it("shows a notice alone at the foot while the page glides", async () => {
    await renderChrome({
      autoScroll: gliding(),
      notice: <Pressable accessibilityRole="button" accessibilityLabel="back" />,
    });
    const names = within(screen.getByTestId(FULL_CHROME_PART.FOOT_STACK))
      .getAllByRole("button")
      .map((node) => node.props.accessibilityLabel);
    expect(names).toEqual(["back"]);
  });

  it("adds the foot's own spacing to the home indicator's inset", async () => {
    mockInsets.bottom = 34;
    await renderChrome();
    const foot = StyleSheet.flatten(screen.getByTestId(FULL_CHROME_PART.FOOT).props.style);
    const stack = StyleSheet.flatten(screen.getByTestId(FULL_CHROME_PART.FOOT_STACK).props.style);
    expect(foot.paddingBottom).toBe(34);
    expect(stack.paddingBottom).toBe(spaceValue("$inline"));
  });

  // The notice stacks above the tray in one column: the player's row pushes
  // it up, and never draws over it.
  it("keeps the notice above the tray's player row, in the same stack", async () => {
    const bar = <Pressable accessibilityRole="button" accessibilityLabel="player" />;
    await renderChrome({
      actions: { ...actions(), player: ({ children }) => children({ bar, shows: true }) },
      notice: <Pressable accessibilityRole="button" accessibilityLabel="back" />,
    });
    await tap();
    const stack = screen.getByTestId(FULL_CHROME_PART.FOOT_STACK);
    const names = within(stack)
      .getAllByRole("button")
      .map((node) => node.props.accessibilityLabel);
    expect(names.slice(0, 2)).toEqual(["back", "player"]);
    const pill = screen.getByLabelText("back").parent;
    expect(StyleSheet.flatten(pill?.props.style)?.position).not.toBe("absolute");
  });

  // A finger beside the pill lands on whatever takes touches at that point;
  // only the pill may, so the page beneath gets it.
  it("lets a press beside the notice through to the page", async () => {
    await renderChrome({
      notice: <Pressable accessibilityRole="button" accessibilityLabel="back" />,
    });
    const foot = screen.getByTestId(FULL_CHROME_PART.FOOT);
    let node = screen.getByRole("button", { name: "back" }).parent;
    const blocking: string[] = [];
    while (node && node !== foot.parent) {
      const style = StyleSheet.flatten(node.props.style) ?? {};
      const events = node.props.pointerEvents ?? style.pointerEvents;
      if (typeof node.type === "string" && events !== "box-none") blocking.push(node.type);
      node = node.parent;
    }
    expect(blocking).toEqual([]);
  });
});

// The toast host is drawn over every screen; the foot tells it where to sit.
describe("FullChrome toast floor", () => {
  const FOOT_HEIGHT = 160;
  const layFoot = (height: number) =>
    fireEvent(screen.getByTestId(FULL_CHROME_PART.FOOT), "layout", {
      nativeEvent: { layout: { x: 0, y: 874 - height, width: 402, height } },
    });
  const floor = () => useToastFloorStore.getState().floor;
  beforeEach(() => {
    useToastFloorStore.setState({ floor: 0 });
    mockFocused = true;
  });
  // Another tab, or a screen pushed over the reader, takes the focus.
  const blurWith = async (
    view: { rerender: (el: ReactElement) => Promise<void> },
    el: ReactElement
  ) => {
    mockFocused = false;
    await view.rerender(el);
  };

  it("keeps a toast shown with the bars up above the tray's lower row", async () => {
    await renderChrome();
    await tap();
    expect(shown()).toBe(true);
    await layFoot(FOOT_HEIGHT);
    expect(floor()).toBe(FOOT_HEIGHT);
  });

  it("keeps a toast above the pill while the bars hide in Hide ayahs", async () => {
    await renderChrome({
      mode: <Pressable accessibilityRole="button" accessibilityLabel="next" />,
    });
    expect(shown()).toBe(false);
    await layFoot(72);
    expect(floor()).toBe(72);
  });

  it("keeps a toast above a notice while the bars hide", async () => {
    await renderChrome({
      notice: <Pressable accessibilityRole="button" accessibilityLabel="back" />,
    });
    await layFoot(64);
    expect(floor()).toBe(64);
  });

  it("leaves the toast its own place while the page glides with the bars hidden", async () => {
    await renderChrome({ autoScroll: gliding() });
    expect(shown()).toBe(false);
    await layFoot(72);
    expect(floor()).toBe(0);
  });

  it("leaves the toast its own place while the glide is on off screen", async () => {
    const view = await renderChrome({ autoScroll: gliding() });
    await layFoot(72);
    await blurWith(view, chromeAt({ autoScroll: gliding() }));
    expect(floor()).toBe(0);
  });

  it("leaves the toast its own place with nothing at the foot, and on leaving", async () => {
    const view = await renderChrome();
    await layFoot(8);
    expect(floor()).toBe(0);
    await tap();
    await layFoot(FOOT_HEIGHT);
    await view.unmount();
    expect(floor()).toBe(0);
  });

  it("leaves the toast its own place while Hide ayahs is on off screen", async () => {
    const mode = <Pressable accessibilityRole="button" accessibilityLabel="next" />;
    const view = await renderChrome({ mode });
    await layFoot(72);
    await blurWith(view, chromeAt({ mode }));
    expect(floor()).toBe(0);
  });

  it("leaves the toast its own place while a notice shows off screen", async () => {
    const notice = <Pressable accessibilityRole="button" accessibilityLabel="back" />;
    const view = await renderChrome({ notice });
    await layFoot(64);
    await blurWith(view, chromeAt({ notice }));
    expect(floor()).toBe(0);
  });

  it("leaves the toast its own place off screen with a screen reader on", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    try {
      const view = await renderChrome();
      await layFoot(FOOT_HEIGHT);
      expect(floor()).toBe(FOOT_HEIGHT);
      await blurWith(view, chromeAt());
      expect(floor()).toBe(0);
    } finally {
      jest.mocked(useScreenReader).mockReturnValue(false);
    }
  });

  it("leaves the toast its own place under a screen pushed over the reader", async () => {
    const view = await renderChrome();
    await tap();
    await layFoot(FOOT_HEIGHT);
    await blurWith(view, chromeAt());
    expect(floor()).toBe(0);
  });

  it("puts the floor back when the reader takes the focus again", async () => {
    const mode = <Pressable accessibilityRole="button" accessibilityLabel="next" />;
    const view = await renderChrome({ mode });
    await layFoot(72);
    await blurWith(view, chromeAt({ mode }));
    mockFocused = true;
    await view.rerender(chromeAt({ mode }));
    expect(floor()).toBe(72);
  });
});

describe("FullChrome taps", () => {
  it("shows the bars on a tap and hides them on the next", async () => {
    await renderChrome();
    expect(shown()).toBe(false);

    await tap();
    expect(shown()).toBe(true);
    expect(screen.getByTestId(TRAY_PART.FRAME)).toBeTruthy();

    await layOutBars();
    await wait(APART_MS);
    await tap();
    expect(shown()).toBe(false);
  });

  it("leaves the bars as they were after a double tap", async () => {
    await renderChrome();

    await tap();
    await layOutBars();
    await wait(APART_MS - 1);
    await tap();

    expect(shown()).toBe(false);
  });

  it("keeps the bars up for a tap made before they are laid out", async () => {
    await renderChrome();

    await tap();
    await wait(60);
    await tap();
    expect(shown()).toBe(true);

    await layOutBars();
    await wait(APART_MS);
    await tap();
    expect(shown()).toBe(false);
  });

  // A layout that never comes ends the arrival at its bound.
  it("takes a tap once the bars' arrival passes its bound with no layout", async () => {
    await renderChrome();

    await tap();
    await wait(BARS_ARRIVAL_MS - 1);
    await tap();
    expect(shown()).toBe(true);

    await wait(APART_MS);
    await tap();
    expect(shown()).toBe(false);
  });

  it("lets a tap hide the bars after a page turn, laid out or not", async () => {
    const { rerender } = await renderChrome();
    await tap();

    await rerender(chromeAt({ page: PAGE + 1 }));
    await wait(QUIET_MS);
    await tap();

    expect(shown()).toBe(false);
  });

  it("shows the bars on a tap made as the reader opens", async () => {
    await renderWithTheme(chromeAt());
    await tap();

    expect(shown()).toBe(true);
  });

  it("hands a sheet's opener the tray button that opened it", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    const opener = createRef<ViewInstance>();
    await renderChrome({ actions: { ...actions(), trayOpeners: { [TrayItem.SETTINGS]: opener } } });

    expect(refTestID(opener.current)).toBe(`${TRAY_PART.ACTIONS}-${TrayItem.SETTINGS}`);
  });

  it("takes a tap 100 ms after the glide turns the page", async () => {
    const autoScroll = gliding();
    const { rerender } = await renderChrome({ autoScroll });

    await rerender(chromeAt({ autoScroll, page: PAGE + 1 }));
    await wait(100);
    await tap();

    expect(shown()).toBe(true);
  });

  // A tap is the only way to Pause mid-glide, so none is dropped, even right
  // after the reader drags the column to another page.
  it("takes a tap at once after a drag to another page while the page glides", async () => {
    const autoScroll = gliding();
    const { rerender } = await renderChrome({ autoScroll });

    await rerender(chromeAt({ autoScroll, page: PAGE + 1 }));
    await tap();

    expect(shown()).toBe(true);
  });

  it("ignores a tap 100 ms after a swipe turns the page", async () => {
    const { rerender } = await renderChrome();

    await rerender(chromeAt({ page: PAGE + 1 }));
    await wait(100);
    await tap();

    expect(shown()).toBe(false);
  });

  it("ignores a tap while a page turn is settling", async () => {
    const { rerender } = await renderChrome();

    await rerender(chromeAt({ page: PAGE + 1 }));
    await wait(TAP_SETTLE_MS - 200);
    await tap();

    expect(shown()).toBe(false);
  });
});

describe("FullChrome hiding", () => {
  it("hides the bars after four seconds", async () => {
    await renderChrome();
    await tap();

    await wait(HIDE_MS - 1);
    expect(shown()).toBe(true);
    await wait(1);

    expect(shown()).toBe(false);
  });

  it("keeps the bars while Go to is open", async () => {
    await renderChrome();
    await tap();

    await pressTitle();
    await wait(HIDE_MS * 3);

    expect(shown()).toBe(true);
    expect(screen.getByText("surah 3")).toBeTruthy();
  });

  it("keeps the bars while the screen hands one sheet to the next", async () => {
    const view = await renderChrome({ actions: { ...actions(), holdsBars: true } });
    await tap();
    await wait(HIDE_MS * 3);
    expect(shown()).toBe(true);

    await view.rerender(chromeAt({ actions: { ...actions(), holdsBars: false } }));
    await wait(HIDE_MS);
    expect(shown()).toBe(false);
  });

  it.each([
    ["ends", State.END],
    ["is cancelled", State.CANCELLED],
  ])("lets the bars hide once a drag on the slider %s", async (_, last) => {
    await renderChrome();
    await tap();
    await fireEvent(screen.getByTestId(ENGINE_SLIDER.TRACK), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 316, height: 40 } },
    });

    await act(() =>
      fireGestureHandler(getByGestureTestId(ENGINE_SLIDER.PAN), [
        { state: State.BEGAN, x: 100 },
        { state: State.ACTIVE, x: 120 },
        { state: last, x: 120 },
      ])
    );
    expect(shown()).toBe(true);
    await wait(HIDE_MS);

    expect(shown()).toBe(false);
  });

  it("keeps the bars shown while a screen reader is on, whatever the taps", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    await renderChrome();
    expect(shown()).toBe(true);

    await tap();
    await wait(HIDE_MS * 3);

    expect(shown()).toBe(true);
  });
});

describe("FullChrome bars", () => {
  it("reads the top bar, then the page, then the tray", async () => {
    await renderChrome();
    await tap();

    const names = screen
      .getAllByRole(/^(button|adjustable)$/)
      .map((node) => node.props.accessibilityLabel);

    expect(names).toEqual([
      i18n.t("common.back"),
      expect.stringContaining(localizedSurahName(2)),
      i18n.t("a11y.quran.chromeSearch"),
      "page",
      hideName(),
      i18n.t("quran.goto.page"),
      i18n.t("quran.library.index"),
      i18n.t("settings.title"),
    ]);
  });

  it("leaves the status bar to the screen and tells it when the bars show", async () => {
    const given = actions();
    const { unmount } = await renderChrome({ actions: given });
    expect(screen.queryByTestId("status-bar")).toBeNull();
    expect(given.onShownChange).toHaveBeenLastCalledWith(false);

    await tap();
    expect(given.onShownChange).toHaveBeenLastCalledWith(true);

    await wait(HIDE_MS);
    expect(given.onShownChange).toHaveBeenLastCalledWith(false);

    await unmount();
    expect(given.onShownChange).toHaveBeenLastCalledWith(null);
  });

  it.each([
    ["pads its own top", null, 0],
    ["draws under the status bar", STATUS_BAR_HEIGHT, STATUS_BAR_HEIGHT],
  ])("pads the top bar to clear the status bar when the screen %s", async (_, under, top) => {
    await renderWithTheme(
      <UnderStatusBarContext value={under}>{chromeAt()}</UnderStatusBarContext>
    );
    await wait(QUIET_MS);
    await tap();

    expect(screen.getByTestId(FULL_CHROME_PART.TOP_BAR)).toHaveStyle({ paddingTop: top });
  });

  it.each([QuranTheme.LIGHT, QuranTheme.NEDAA_DARK])(
    "lays %s paper behind the top bar, so no page edge shows above it",
    async (quranTheme) => {
      await renderChrome({ quranTheme });
      expect(screen.queryByTestId(FULL_CHROME_PART.TOP_VEIL)).toBeNull();

      await tap();
      const paper = QURAN_THEME_COLORS[quranTheme].background;
      const veil = screen.getByTestId(FULL_CHROME_PART.TOP_VEIL);
      expect(veil).toHaveStyle({ backgroundColor: paper, top: 0, bottom: 0 });
      expect(veil.props.pointerEvents).toBe("none");
      const fade = screen.getByTestId(FULL_CHROME_PART.TOP_FADE);
      const { experimental_backgroundImage: image } = StyleSheet.flatten(fade.props.style);
      expect(image).toBe(`linear-gradient(180deg, ${paper}, ${paper}00)`);
      expect(fade.props.pointerEvents).toBe("none");
    }
  );

  it("names the place in the title and opens Go to from it", async () => {
    await renderChrome();
    await tap();

    const title = screen.getByTestId(FULL_CHROME_PART.TITLE);
    expect(title.props.accessibilityRole).toBe("button");
    expect(title.props.accessibilityLabel).toBe(titleName());
    expect(title.props.accessibilityHint).toBe(i18n.t("a11y.quran.chromeTitleHint"));
  });

  it("jumps through Go to and closes it", async () => {
    const onGoTo = jest.fn();
    await renderChrome({ onGoTo });
    await tap();

    await pressTitle();
    await fireEvent.press(screen.getByText("surah 3"));

    expect(onGoTo).toHaveBeenCalledWith(50, undefined);
    expect(screen.queryByText("surah 3")).toBeNull();
  });

  it("hides the bars before it opens an action's own screen", async () => {
    const given = actions();
    await renderChrome({ actions: given });
    await tap();

    await fireEvent.press(screen.getByRole("button", { name: i18n.t("quran.library.index") }));

    expect(given.tray[TrayItem.INDEX]).toHaveBeenCalledTimes(1);
    expect(shown()).toBe(false);
  });

  it("keeps the bars up when Hide ayahs starts", async () => {
    const given = { ...actions(), tray: { [TrayItem.HIDE]: jest.fn() } };
    await renderChrome({ actions: given });
    await tap();

    await fireEvent.press(screen.getByRole("button", { name: i18n.t("quran.hideAyahs.title") }));

    expect(given.tray[TrayItem.HIDE]).toHaveBeenCalledTimes(1);
    expect(shown()).toBe(true);
  });

  it("gives the bars a full wait from a Hide ayahs press, then hides them", async () => {
    const given = { ...actions(), tray: { [TrayItem.HIDE]: jest.fn() } };
    await renderChrome({ actions: given });
    await tap();
    await wait(HIDE_MS - 1000);

    await fireEvent.press(screen.getByRole("button", { name: i18n.t("quran.hideAyahs.title") }));
    await wait(HIDE_MS - 1);
    expect(shown()).toBe(true);
    await wait(1);

    expect(shown()).toBe(false);
  });

  it("puts a mode's row in the tray, and in a pill while the bars hide", async () => {
    const mode = <Pressable accessibilityRole="button" accessibilityLabel="mode" />;
    await renderChrome({ mode, hiding: true, inkBottom: INK_BOTTOM });
    await layOutPill();
    const pill = () => within(screen.getByTestId(HIDE_PILL_PART.ROW));

    expect(pill().getByRole("button", { name: "mode" })).toBeOnTheScreen();
    expect(screen.queryByTestId(TRAY_PART.FRAME)).toBeNull();

    await tap();
    const tray = within(screen.getByTestId(TRAY_PART.FRAME));
    expect(tray.getByRole("button", { name: "mode" })).toBeOnTheScreen();
    expect(tray.queryByTestId(TRAY_PART.SLIDER)).toBeNull();
    expect(screen.getAllByRole("button", { name: "mode" })).toHaveLength(1);
    expect(screen.getByTestId(`${TRAY_PART.ACTIONS}-${TrayItem.INDEX}`)).toBeOnTheScreen();
  });

  it("sits the pill under the last line, its touch growing down only", async () => {
    mockInsets.bottom = PHONE_INSET;
    const mode = <Pressable accessibilityRole="button" accessibilityLabel="mode" />;
    await renderChrome({ mode, hiding: true, inkBottom: INK_BOTTOM });
    await layOutPill();
    const row = StyleSheet.flatten(screen.getByTestId(HIDE_PILL_PART.ROW).props.style);
    const surface = StyleSheet.flatten(screen.getByTestId(HIDE_PILL_PART.SURFACE).props.style);

    // The row's box is the touch area: it starts at the pill's top edge.
    expect(row.top).toBe(mockWindow.height - PHONE_INSET - HIDE_PILL.HEIGHT);
    expect(row.top).toBeGreaterThanOrEqual(INK_BOTTOM + HIDE_PILL.GAP);
    expect(row.height).toBe(getTokenValue("$target", "size"));
    expect(surface).toMatchObject({ top: 0, height: HIDE_PILL.HEIGHT });
    mockInsets.bottom = 0;
  });

  // The page's number stands above the band, and the pill draws over it.
  it("lifts the pill over the band Android keeps for the hizb plaque", async () => {
    const os = jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    mockInsets.bottom = PHONE_INSET;
    const mode = <Pressable accessibilityRole="button" accessibilityLabel="mode" />;
    await renderChrome({ mode, hiding: true, inkBottom: INK_BOTTOM - HIZB_MAX_DROP });
    await layOutPill();
    const row = StyleSheet.flatten(screen.getByTestId(HIDE_PILL_PART.ROW).props.style);
    expect(row.top).toBe(mockWindow.height - PHONE_INSET - HIZB_MAX_DROP - HIDE_PILL.HEIGHT);
    mockInsets.bottom = 0;
    os.restore();
  });

  it.each([
    ["", false],
    [", with Reduce Motion on", true],
  ])("takes no tap for a moment after the bars drop%s", async (_, reduced) => {
    jest.mocked(useReducedMotion).mockReturnValue(reduced);
    const onPress = jest.fn();
    const mode = (
      <Pressable accessibilityRole="button" accessibilityLabel="mode" onPress={onPress} />
    );
    await renderChrome({ mode, hiding: true, inkBottom: INK_BOTTOM });
    await tap();
    await layOutBars();
    await wait(APART_MS);
    await tap();
    expect(shown()).toBe(false);
    await layOutPill();

    await fireEvent.press(screen.getByRole("button", { name: "mode" }));
    expect(onPress).not.toHaveBeenCalled();

    await wait(HIDE_PILL_GUARD_MS);
    await fireEvent.press(screen.getByRole("button", { name: "mode" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    jest.mocked(useReducedMotion).mockReturnValue(false);
  });

  // The row takes the touch itself, so the page beneath shows no word.
  it("keeps a tap on the row from the page under it for that moment", async () => {
    const mode = <Pressable accessibilityRole="button" accessibilityLabel="mode" />;
    await renderChrome({ mode, hiding: true, inkBottom: INK_BOTTOM });
    await tap();
    await wait(APART_MS);
    await tap();
    await layOutPill();
    const touches = () => screen.getByTestId(HIDE_PILL_PART.ROW).props.pointerEvents;

    expect(touches()).toBe("box-only");
    await wait(HIDE_PILL_GUARD_MS);
    expect(touches()).toBe("box-none");
  });

  describe("pill placement", () => {
    const mode = <Pressable accessibilityRole="button" accessibilityLabel="mode" />;
    const rowBox = () => StyleSheet.flatten(screen.getByTestId(HIDE_PILL_PART.ROW).props.style);
    const surfaceBox = () =>
      StyleSheet.flatten(screen.getByTestId(HIDE_PILL_PART.SURFACE).props.style);

    afterEach(() => {
      mockInsets.bottom = 0;
    });

    it("lifts the notice above the pill, the two never overlapping", async () => {
      mockInsets.bottom = PHONE_INSET;
      await renderChrome({
        mode,
        hiding: true,
        inkBottom: INK_BOTTOM,
        notice: <Pressable accessibilityRole="button" accessibilityLabel="back" />,
      });
      await layOutPill();
      const row = rowBox();
      const foot = StyleSheet.flatten(screen.getByTestId(FULL_CHROME_PART.FOOT).props.style);
      const stack = screen.getByTestId(FULL_CHROME_PART.FOOT_STACK);

      expect(foot.paddingBottom).toBe(mockWindow.height - row.top);
      // The notice's bottom edge: the foot's lift, then the stack's own gap.
      const noticeBottom =
        mockWindow.height -
        foot.paddingBottom -
        StyleSheet.flatten(stack.props.style).paddingBottom;
      expect(noticeBottom).toBeLessThan(row.top);
      expect(screen.getByRole("button", { name: "back" })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "mode" })).toBeOnTheScreen();

      await tap();
      expect(
        StyleSheet.flatten(screen.getByTestId(FULL_CHROME_PART.FOOT).props.style)
      ).toMatchObject({ paddingBottom: PHONE_INSET });
    });

    it("waits for the ink on a phone without a home bar, so it covers no text", async () => {
      await renderChrome({ mode, hiding: true, inkBottom: null });
      await layOutPill();
      expect(screen.queryByTestId(HIDE_PILL_PART.ROW)).toBeNull();
    });

    it("keeps its touch box on the screen", async () => {
      await renderChrome({ mode, hiding: true, inkBottom: mockWindow.height - 41 });
      await layOutPill();
      const row = rowBox();
      expect(row.top + row.height).toBeLessThanOrEqual(mockWindow.height);
      expect(surfaceBox().top).toBe(HIDE_PILL.GAP);
    });

    it("sits in the strip over the home indicator while the page scrolls", async () => {
      mockInsets.bottom = PHONE_INSET;
      await renderChrome({ mode, hiding: true, inkBottom: null, scrolls: true });
      await layOutPill();
      expect(rowBox().top).toBe(mockWindow.height - HIDE_PILL.INDICATOR - HIDE_PILL.HEIGHT);
      expect(surfaceBox()).toMatchObject({ top: 0, height: HIDE_PILL.HEIGHT });
    });

    it("shows the page's number at the pill's trailing end", async () => {
      mockInsets.bottom = PHONE_INSET;
      await renderChrome({ mode, hiding: true, inkBottom: INK_BOTTOM, version: MushafVersion.V4 });
      await layOutPill();
      const pill = within(screen.getByTestId(HIDE_PILL_PART.ROW));
      const number = pill.getByTestId(`${HIDE_PILL_PART.NUMBER}-${PAGE}`);
      expect(number).toBeOnTheScreen();
      expect(pill.getByLabelText(i18n.t("a11y.quran.page", { page: PAGE }))).toBeOnTheScreen();
      const row = number.parent!.parent!;
      const kids = row.children.filter((c) => typeof c !== "string");
      expect(kids[kids.length - 1]).toBe(number.parent);
    });

    // Laid out from the start edge: left in English, right in Arabic.
    it.each([
      ["English", false, [PAGE, PAGE - 1]],
      ["Arabic", true, [PAGE - 1, PAGE]],
    ])(
      "shows both numbers on a spread in %s, the earlier page on the right",
      async (_, isRTL, want) => {
        mockInsets.bottom = PHONE_INSET;
        await renderWithTheme(
          chromeAt({
            mode,
            hiding: true,
            inkBottom: INK_BOTTOM,
            spread: true,
            version: MushafVersion.V4,
          }),
          { isRTL }
        );
        await wait(QUIET_MS);
        await layOutPill();
        const pill = within(screen.getByTestId(HIDE_PILL_PART.ROW));
        // Page 42 shares its spread with 41, the earlier page.
        const order = pill
          .getAllByTestId(new RegExp(`^${HIDE_PILL_PART.NUMBER}-`))
          .map((n) => n.props.testID);
        expect(order).toEqual(want.map((page) => `${HIDE_PILL_PART.NUMBER}-${page}`));
      }
    );
  });

  it("moves the page by its hinge shift", async () => {
    jest.mocked(useHingeShift).mockReturnValue(42);
    await renderChrome({ spread: true });
    expect(useHingeShift).toHaveBeenLastCalledWith(true);
    const page = screen.getByTestId(FULL_CHROME_PART.PAGE);
    expect(StyleSheet.flatten(page.props.style).transform).toEqual([{ translateX: 42 }]);
    jest.mocked(useHingeShift).mockReturnValue(0);
  });

  it("goes back from the back button", async () => {
    const given = actions();
    await renderChrome({ actions: given });
    await tap();

    await fireEvent.press(screen.getByRole("button", { name: i18n.t("common.back") }));

    expect(given.onBack).toHaveBeenCalledTimes(1);
  });
});

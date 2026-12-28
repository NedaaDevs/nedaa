import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { cloneElement, createRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import {
  SIMPLE_TRAY_ORDER,
  TRAY_KEEPS_BARS,
  TRAY_LOOK,
  TRAY_PART,
} from "@/components/quran/engine/chrome/Tray";
import SimpleChrome, { SIMPLE_CHROME_PART } from "@/components/quran/engine/chrome/SimpleChrome";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { AutoScrollSpeed, QuranTheme } from "@/enums/quran";
import { EnginePageSize, TrayItem } from "@/enums/quranReader";
import { useHingeShift } from "@/hooks/useHingeShift";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";
import { DYNAMIC_ISLAND_INSETS } from "@/test-helpers/safeAreaInsets";
import i18n from "@/localization/i18n";
import { refTestID } from "@/test-helpers/hostRef";
import { renderWithTheme } from "@/test-helpers/theme";
import { juzForPage } from "@/utils/juz";
import { formatNumberToLocale } from "@/utils/number";
import { CHROME_HIDE_AFTER_MS, DOUBLE_TAP_GAP_MS, TAP_MAX_MS } from "@/utils/readerGestures";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
// As the library: the nearest provider's insets, a phone's at the root.
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const { use: useContext } = jest.requireActual("react");
  const { DYNAMIC_ISLAND_INSETS } = jest.requireActual("@/test-helpers/safeAreaInsets");
  return {
    ...actual,
    useSafeAreaInsets: () => useContext(actual.SafeAreaInsetsContext) ?? DYNAMIC_ISLAND_INSETS,
  };
});
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/hooks/useHingeShift", () => ({ useHingeShift: jest.fn(() => 0) }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ open, children }: { open?: boolean; children: ReactNode }) =>
    open === false ? null : children,
}));
// Go to's index, as one row that picks page 50.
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

const PAGE = 42;
const PAGE_LABEL = "page";
const PAGE_FOOT_INSET = "page-foot-inset";
const STATUS_BAR_HEIGHT = 47;
const SIMPLE_BUTTON_HEIGHT = 64;
// Taps this far apart are two taps, not one double tap.
const APART_MS = DOUBLE_TAP_GAP_MS + TAP_MAX_MS;

const actions = (): ChromeActions => ({
  onBack: jest.fn(),
  onSearch: jest.fn(),
  onShownChange: jest.fn(),
  tray: {
    [TrayItem.INDEX]: jest.fn(),
    [TrayItem.LISTEN]: jest.fn(),
    [TrayItem.SETTINGS]: jest.fn(),
  },
});

type SizeChoice = Parameters<typeof SimpleChrome>[0]["sizeChoice"];

const chromeWith = (
  chromeActions = actions(),
  onGoTo = jest.fn(),
  notice?: ReactNode,
  sizeChoice?: SizeChoice
) => (
  <SimpleChrome
    page={PAGE}
    quranTheme={QuranTheme.LIGHT}
    onGoTo={onGoTo}
    actions={chromeActions}
    notice={notice}
    sizeChoice={sizeChoice}>
    {(onTap) => (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={PAGE_LABEL}
          onPress={() => onTap()}
        />
        <PageFootInset />
      </>
    )}
  </SimpleChrome>
);

// The bottom inset the page leaves room for, as the pager reads it.
const PageFootInset = () => <Text testID={PAGE_FOOT_INSET}>{useSafeAreaInsets().bottom}</Text>;
const pageFootInset = () => Number(screen.getByTestId(PAGE_FOOT_INSET).props.children);

const titleName = () =>
  i18n.t("a11y.quran.chromeTitle", {
    surah: localizedSurahName(2),
    juz: formatNumberToLocale(String(juzForPage(PAGE))),
    page: formatNumberToLocale(String(PAGE)),
  });

const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const indexName = () => i18n.t("quran.library.index");
const listenName = () => i18n.t("quran.ayahSheet.listen");
const settingsName = () => i18n.t("settings.title");

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const tapPage = () => fireEvent.press(screen.getByRole("button", { name: PAGE_LABEL }));
const showName = () => i18n.t("a11y.quran.showControls");
const hideName = () => i18n.t("a11y.quran.hideControls");
/** The button called by its name, with no finger on the screen. */
const call = (name: string) => fireEvent(screen.getByRole("button", { name }), "accessibilityTap");
const barsShown = () => screen.queryByTestId(SIMPLE_CHROME_PART.TOP_BAR) !== null;
const bottomShown = () => screen.queryByTestId(SIMPLE_CHROME_PART.BOTTOM_BAR) !== null;
const buttonNames = () =>
  screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);

// Renders past the opening wait, so the page is alone.
const renderAtRest = async (chrome = chromeWith()) => {
  const view = await renderWithTheme(chrome);
  await wait(CHROME_HIDE_AFTER_MS);
  return view;
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(useScreenReader).mockReturnValue(false);
  jest.mocked(useReducedMotion).mockReturnValue(false);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("SimpleChrome", () => {
  it("shows the notice over the page", async () => {
    const notice = <Pressable accessibilityRole="button" accessibilityLabel="back" />;
    await renderWithTheme(chromeWith(actions(), jest.fn(), notice));
    expect(screen.getByRole("button", { name: "back" })).toBeOnTheScreen();
  });

  it("hands a sheet's opener the large button that opened it", async () => {
    const opener = createRef<ViewInstance>();
    const trayOpeners = { [TrayItem.SETTINGS]: opener };
    await renderWithTheme(chromeWith({ ...actions(), trayOpeners }));

    expect(refTestID(opener.current)).toBe(`${TRAY_PART.ACTIONS}-${TrayItem.SETTINGS}`);
  });

  it("opens with its bars, then leaves the page alone", async () => {
    await renderWithTheme(chromeWith());
    expect(barsShown()).toBe(true);
    expect(bottomShown()).toBe(true);

    await wait(CHROME_HIDE_AFTER_MS);

    expect(barsShown()).toBe(false);
    expect(bottomShown()).toBe(false);
    expect(buttonNames()).toEqual([PAGE_LABEL, showName()]);
  });

  it("shows on a tap the way back, Go to and the three named buttons", async () => {
    await renderAtRest();

    await tapPage();

    expect(buttonNames()).toEqual([
      i18n.t("common.back"),
      titleName(),
      PAGE_LABEL,
      hideName(),
      indexName(),
      listenName(),
      settingsName(),
    ]);
  });

  it("puts the bars away on the next tap", async () => {
    await renderAtRest();
    await tapPage();
    await wait(APART_MS);

    await tapPage();

    expect(barsShown()).toBe(false);
  });

  it("puts the bars away by itself after the wait", async () => {
    await renderAtRest();
    await tapPage();
    await wait(CHROME_HIDE_AFTER_MS - 1);
    expect(barsShown()).toBe(true);

    await wait(1);

    expect(barsShown()).toBe(false);
  });

  it("keeps the bars up while Go to is open", async () => {
    await renderAtRest();
    await tapPage();
    await user().press(screen.getByRole("button", { name: titleName() }));

    await wait(CHROME_HIDE_AFTER_MS * 2);

    expect(barsShown()).toBe(true);
  });

  it("keeps every control in reach of a screen reader, without a tap", async () => {
    await renderAtRest();
    expect(barsShown()).toBe(false);

    jest.mocked(useScreenReader).mockReturnValue(true);
    await screen.rerender(chromeWith());
    await wait(CHROME_HIDE_AFTER_MS);
    await tapPage();

    expect(buttonNames()).toEqual([
      i18n.t("common.back"),
      titleName(),
      PAGE_LABEL,
      indexName(),
      listenName(),
      settingsName(),
    ]);
  });

  it("shows its bars when called by name, until they are closed by name", async () => {
    await renderAtRest();
    await call(showName());
    expect(barsShown()).toBe(true);

    await wait(CHROME_HIDE_AFTER_MS * 5);
    expect(barsShown()).toBe(true);

    await call(hideName());
    expect(barsShown()).toBe(false);
    expect(screen.getByRole("button", { name: showName() })).toBeOnTheScreen();
  });

  it("puts bars called by name away on a tap, and times the next tap's bars", async () => {
    await renderAtRest();
    await call(showName());
    await wait(APART_MS);
    await tapPage();
    expect(barsShown()).toBe(false);

    await wait(APART_MS);
    await tapPage();
    expect(barsShown()).toBe(true);
    await wait(CHROME_HIDE_AFTER_MS);
    expect(barsShown()).toBe(false);
  });

  it("keeps bars called by name through a tap made as they arrive", async () => {
    await renderAtRest();
    await call(showName());
    await tapPage();
    expect(barsShown()).toBe(true);
  });

  it("lets every touch through its named button to the page", async () => {
    await renderAtRest();
    expect(screen.getByRole("button", { name: showName() }).props.pointerEvents).toBe("box-none");
  });

  it("offers a screen reader no named button, as its bars stay up", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    await renderAtRest();
    expect(screen.queryByRole("button", { name: showName() })).toBeNull();
    expect(screen.queryByRole("button", { name: hideName() })).toBeNull();
  });

  it("lays its bars over the page, so the page never moves", async () => {
    await renderWithTheme(chromeWith());

    for (const part of [SIMPLE_CHROME_PART.TOP, SIMPLE_CHROME_PART.FOOT]) {
      const style = StyleSheet.flatten(screen.getByTestId(part).props.style) ?? {};
      expect(style.position).toBe("absolute");
    }
  });

  it("sets the page between its bars while a screen reader holds them up", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    await renderAtRest();

    for (const part of [SIMPLE_CHROME_PART.TOP, SIMPLE_CHROME_PART.FOOT]) {
      const style = StyleSheet.flatten(screen.getByTestId(part).props.style) ?? {};
      expect(style.position).not.toBe("absolute");
    }
    // The bottom bar covers the home indicator, so the page leaves no room for it.
    expect(pageFootInset()).toBe(0);
  });

  it("leaves the page room for the home indicator under its floating bars", async () => {
    await renderAtRest();

    expect(pageFootInset()).toBe(DYNAMIC_ISLAND_INSETS.bottom);
  });

  it.each([
    ["fades its bars in", false, true],
    ["shows its bars at once with Reduce Motion on", true, false],
  ])("%s", async (_case, reduced, animates) => {
    jest.mocked(useReducedMotion).mockReturnValue(reduced);
    await renderAtRest();
    await tapPage();

    for (const part of [SIMPLE_CHROME_PART.TOP, SIMPLE_CHROME_PART.BOTTOM_MOTION]) {
      expect(screen.getByTestId(part).props.entering !== undefined).toBe(animates);
    }
  });

  it("tells the screen when its bars show and when they leave", async () => {
    const chromeActions = actions();
    await renderAtRest(chromeWith(chromeActions));
    expect(chromeActions.onShownChange).toHaveBeenLastCalledWith(false);

    await tapPage();
    expect(chromeActions.onShownChange).toHaveBeenLastCalledWith(true);

    await wait(CHROME_HIDE_AFTER_MS);
    expect(chromeActions.onShownChange).toHaveBeenLastCalledWith(false);
  });

  it("tells the screen its bars show for as long as a screen reader holds them", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    const chromeActions = actions();
    await renderAtRest(chromeWith(chromeActions));

    expect(jest.mocked(chromeActions.onShownChange!).mock.calls).toEqual([[true]]);
  });

  it("puts the bars away as Index opens", async () => {
    const chromeActions = actions();
    await renderAtRest(chromeWith(chromeActions));
    await tapPage();

    await user().press(screen.getByRole("button", { name: indexName() }));

    expect(chromeActions.tray[TrayItem.INDEX]).toHaveBeenCalledTimes(1);
    expect(barsShown()).toBe(false);
  });

  it("keeps the bars a full wait after Listening", async () => {
    const chromeActions = actions();
    await renderAtRest(chromeWith(chromeActions));
    await tapPage();
    await wait(CHROME_HIDE_AFTER_MS - 1);

    await fireEvent.press(screen.getByRole("button", { name: listenName() }));
    await wait(CHROME_HIDE_AFTER_MS - 1);

    expect(chromeActions.tray[TrayItem.LISTEN]).toHaveBeenCalledTimes(1);
    expect(barsShown()).toBe(true);
  });

  it.each(SIMPLE_TRAY_ORDER)(
    "keeps the bars a full wait after %s only if it keeps them in every view",
    async (item) => {
      const chromeActions = actions();
      await renderAtRest(chromeWith(chromeActions));
      await tapPage();
      await wait(CHROME_HIDE_AFTER_MS - 1);

      await fireEvent.press(screen.getByRole("button", { name: i18n.t(TRAY_LOOK[item].label) }));
      await wait(CHROME_HIDE_AFTER_MS - 1);

      expect(chromeActions.tray[item]).toHaveBeenCalledTimes(1);
      expect(barsShown()).toBe(TRAY_KEEPS_BARS.has(item));
    }
  );

  it("restarts the wait when the page size changes from the bars", async () => {
    const sizeChoice = { value: EnginePageSize.LARGER, onChange: jest.fn() };
    await renderAtRest(chromeWith(actions(), jest.fn(), undefined, sizeChoice));
    await tapPage();
    await wait(CHROME_HIDE_AFTER_MS - 1);

    await fireEvent.press(
      screen.getByRole("radio", { name: i18n.t("quran.engine.pageSize.whole") })
    );
    await wait(CHROME_HIDE_AFTER_MS - 1);

    expect(sizeChoice.onChange).toHaveBeenCalledWith(EnginePageSize.WHOLE);
    expect(barsShown()).toBe(true);
    await wait(1);
    expect(barsShown()).toBe(false);
  });

  it("changes the page size from the bars, where the screen offers it", async () => {
    const onChange = jest.fn();
    await renderWithTheme(
      chromeWith(actions(), jest.fn(), undefined, { value: EnginePageSize.LARGER, onChange })
    );

    await user().press(screen.getByRole("radio", { name: i18n.t("quran.engine.pageSize.whole") }));

    expect(onChange).toHaveBeenCalledWith(EnginePageSize.WHOLE);
  });

  it("draws no page size where the screen does not offer it", async () => {
    await renderWithTheme(chromeWith());

    expect(screen.queryByRole("radio", { name: i18n.t("quran.engine.pageSize.whole") })).toBeNull();
  });

  // Over the page the bars float as cards, as the app's tab bar does.
  it("draws its bars as floating cards", async () => {
    await renderWithTheme(chromeWith());

    for (const part of [SIMPLE_CHROME_PART.TOP_BAR, SIMPLE_CHROME_PART.BOTTOM_BAR]) {
      const style = StyleSheet.flatten(screen.getByTestId(part).props.style) ?? {};
      expect(style.borderRadius).toBeGreaterThan(0);
    }
    expect(screen.getByTestId(SIMPLE_CHROME_PART.TOP_VEIL)).toBeOnTheScreen();
  });

  it("tells the screen it is there, and that it left", async () => {
    const chromeActions = actions();
    const { unmount } = await renderWithTheme(chromeWith(chromeActions));
    expect(chromeActions.onShownChange).toHaveBeenLastCalledWith(true);

    await act(() => unmount());

    expect(chromeActions.onShownChange).toHaveBeenLastCalledWith(null);
  });

  it("leaves Search to the Index", async () => {
    await renderWithTheme(chromeWith());

    expect(screen.queryByRole("button", { name: i18n.t("a11y.quran.chromeSearch") })).toBeNull();
  });

  it("names each large button by its visible word and runs its action", async () => {
    const chromeActions = actions();
    await renderWithTheme(chromeWith(chromeActions));

    for (const [name, item] of [
      [indexName(), TrayItem.INDEX],
      [listenName(), TrayItem.LISTEN],
      [settingsName(), TrayItem.SETTINGS],
    ] as const) {
      await wait(APART_MS);
      if (!barsShown()) await tapPage();
      const button = screen.getByRole("button", { name });
      expect(button).toHaveTextContent(name);
      expect(StyleSheet.flatten(button.props.style).minHeight).toBe(SIMPLE_BUTTON_HEIGHT);
      await user().press(button);
      expect(chromeActions.tray[item]).toHaveBeenCalledTimes(1);
    }
  });

  it("opens Go to from the title and jumps to the page picked", async () => {
    const onGoTo = jest.fn();
    await renderWithTheme(chromeWith(actions(), onGoTo));

    await user().press(screen.getByRole("button", { name: titleName() }));
    await user().press(screen.getByRole("button", { name: "surah 3" }));

    expect(onGoTo).toHaveBeenCalledWith(50, undefined);
  });

  it("reads the top bar, then the page, then the large buttons", async () => {
    await renderWithTheme(chromeWith());

    const names = screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);

    expect(names).toEqual([
      i18n.t("common.back"),
      titleName(),
      PAGE_LABEL,
      hideName(),
      indexName(),
      listenName(),
      settingsName(),
    ]);
  });

  it("reads the player row before the large buttons, in its bottom bar", async () => {
    const bar = <Pressable accessibilityRole="button" accessibilityLabel="player" />;
    await renderWithTheme(
      chromeWith({ ...actions(), player: ({ children }) => children({ bar, shows: true }) })
    );

    const names = screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);
    expect(names.slice(-4)).toEqual([
      "player",
      indexName(),
      i18n.t("audioPlayer.group"),
      settingsName(),
    ]);
    expect(screen.getByTestId(SIMPLE_CHROME_PART.BOTTOM_BAR)).toContainElement(
      screen.getByLabelText("player")
    );
  });

  it.each([
    ["pads its own top", null, 0],
    ["draws under the status bar", STATUS_BAR_HEIGHT, STATUS_BAR_HEIGHT],
  ])("clears the status bar when the screen %s", async (_case, context, padding) => {
    await renderWithTheme(
      <UnderStatusBarContext value={context}>{chromeWith()}</UnderStatusBarContext>
    );

    const style = StyleSheet.flatten(screen.getByTestId(SIMPLE_CHROME_PART.TOP).props.style);
    expect(style.paddingTop).toBe(padding);
  });

  const autoScroll = {
    playing: false,
    onPlayingChange: jest.fn(),
    disabled: false,
    pace: AutoScrollSpeed.SLOW,
    onPaceChange: jest.fn(),
  };
  const pageStyle = () =>
    StyleSheet.flatten(screen.getByTestId(SIMPLE_CHROME_PART.PAGE).props.style);

  it.each([
    { name: "runs its pages from the window's top", scrolls: false, held: false, top: 0 },
    {
      name: "starts its scroll below the status bar",
      scrolls: true,
      held: false,
      top: STATUS_BAR_HEIGHT,
    },
    { name: "starts its page at held bars", scrolls: true, held: true, top: 0 },
  ])("$name, bars shown or hidden", async ({ scrolls, held, top }) => {
    jest.mocked(useScreenReader).mockReturnValue(held);
    await renderWithTheme(
      <UnderStatusBarContext value={STATUS_BAR_HEIGHT}>
        {cloneElement(chromeWith(), { autoScroll: scrolls ? autoScroll : undefined })}
      </UnderStatusBarContext>
    );
    expect(barsShown()).toBe(true);
    expect(pageStyle().paddingTop).toBe(top);

    await wait(CHROME_HIDE_AFTER_MS);

    expect(barsShown()).toBe(held);
    expect(pageStyle().paddingTop).toBe(top);
  });

  it("keeps two pages on the hinge", async () => {
    jest.mocked(useHingeShift).mockReturnValue(42);
    await renderWithTheme(cloneElement(chromeWith(), { spread: true }));

    expect(useHingeShift).toHaveBeenLastCalledWith(true);
    expect(pageStyle().transform).toEqual([{ translateX: 42 }]);
    jest.mocked(useHingeShift).mockReturnValue(0);
  });
});

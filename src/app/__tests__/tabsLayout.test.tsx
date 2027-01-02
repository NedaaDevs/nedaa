// First, before expo-router's testing library: that library re-mocks Reanimated
// as it loads, and the bar must bind to the mock below, not to its empty one.
import TabsLayout, { TAB_BAR_PART, TAB_ROUTES } from "@/app/(tabs)/_layout";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, parse } from "node:path";
import { useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { router, Slot, Stack, usePathname, type Href } from "expo-router";
import { userEvent, within } from "@testing-library/react-native";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { screenTopEdgeId } from "@/components/navigation/screen-edge";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { AppDirection, AppLocale, AppMode, HiddenTab, OpeningTab } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { useAppStore } from "@/stores/app";
import { useQuranStore } from "@/stores/quran";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import { DUBAI_PLACE, keepPlaces } from "@/test-helpers/savedPlaces";
import { normalizeRoutePath, REPO_ROOT } from "@/test-helpers/routeTree";
import config from "../../../tamagui.config";
import { isDarkMode } from "@/utils/appearance";
import { getTokenValue, TamaguiProvider } from "tamagui";
import { RTLContext } from "@/contexts/RTLContext";
import { controlProblems } from "@/test-helpers/controls";
import { useTabBarFrameStore } from "@/stores/tabBarFrame";
import { TAB_BAR_ITEM_PART } from "@/components/ui/tab-bar-item";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { clearHaptics, firedHaptics } from "@/test-helpers/hapticMock";
import { tabBarEdgeGap } from "@/utils/safeArea";
import { FOLD_AXIS, FOLD_STATE } from "@/constants/Fold";
import type { Fold } from "@/hooks/useFold";
import type { VerticalBarEdgeIOS } from "expo-status-bar";
import type { TabBarScroll } from "@/contexts/TabBarScrollContext";
import { RAIL_PLAYER_ID, SIDE_RAIL_PART } from "@/components/ui/side-rail";
import { ScreenSky, SKY_PART } from "@/components/ui/sky-background";
import { APPLE_EDGE, COLUMN_TABS_TOP } from "@/constants/TabPlacement";
import { NARROW, PANE_PART, PanePair } from "@/components/ui/pane-pair";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { paneLayout } from "@/utils/paneLayout";
import { PANES } from "@/constants/Panes";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

// The side Apple's system bars take on the iPhone Duo; none elsewhere.
let mockEdge: VerticalBarEdgeIOS | null = null;
// The safe area the app reports; none unless a test sets a side.
const NO_SAFE_AREA = { top: 0, bottom: 0, left: 0, right: 0 };
let mockInsets = NO_SAFE_AREA;
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));

// The fold the app reports; none unless a test sets one.
let mockHinge: Fold = { state: FOLD_STATE.NONE };
jest.mock("@/hooks/useFold", () => ({
  ...jest.requireActual("@/hooks/useFold"),
  useFold: () => mockHinge,
}));

jest.mock("expo-status-bar", () => ({
  ...jest.requireActual("expo-status-bar"),
  useVerticalBarEdgeIOS: () => mockEdge,
}));

const TAB_BAR_TRACK = TAB_BAR_ITEM_PART.TRACK;

// The player reaches native audio modules that jest does not load; this stands
// in for it while the Quran plays, so only where it is left out matters.
const mockMiniPlayerId = "quran-mini-player-stand-in";
// It keeps its full sheet's open state, as the real player does.
const mockSheetId = "full-player-sheet-stand-in";
const mockPlayerMounts = { count: 0 };
jest.mock("@/components/audio/AudioPlayer", () => {
  const { Pressable, View } = jest.requireActual<typeof import("react-native")>("react-native");
  const { useEffect, useState } = jest.requireActual<typeof import("react")>("react");
  return {
    AudioPlayer: ({ hideQuran }: { hideQuran?: boolean }) => {
      const [open, setOpen] = useState(false);
      useEffect(() => {
        mockPlayerMounts.count += 1;
      }, []);
      if (hideQuran) return null;
      return (
        <Pressable
          testID={mockMiniPlayerId}
          accessibilityRole="button"
          accessibilityLabel="Open the player"
          style={{ minWidth: 44, minHeight: 44 }}
          onPress={() => setOpen(true)}>
          {open ? <View testID={mockSheetId} /> : null}
        </Pressable>
      );
    },
  };
});

// The tabs' fold values, caught as the layout makes them.
const mockFold: { current: TabBarScroll | null } = { current: null };
jest.mock("@/components/ui/tab-bar-item/scroll", () => {
  const actual = jest.requireActual<typeof import("@/components/ui/tab-bar-item/scroll")>(
    "@/components/ui/tab-bar-item/scroll"
  );
  return {
    ...actual,
    useTabBarScrollValues: () => {
      const values = actual.useTabBarScrollValues();
      mockFold.current = values;
      return values;
    },
  };
});

const LAYOUT = "_layout";

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

/** Today's content, reporting the room it leaves for the bar. */
const TodayStandIn = () => <Text testID="inset">{useTabBarInset()}</Text>;

let toolsMounts = 0;
const ToolsScreen = () => {
  useEffect(() => {
    toolsMounts += 1;
  }, []);
  return null;
};

/** The root's theme choice, as the app layout makes it from the stored mode. */
// The app's direction; the wide-window tests read both.
const direction = { rtl: false };

const ModeTheme = ({ children }: { children: React.ReactNode }) => {
  const mode = useAppStore((state) => state.mode);
  const dark = isDarkMode(mode, useColorScheme());
  const { rtl } = direction;
  return (
    <TamaguiProvider config={config} defaultTheme={dark ? AppMode.DARK : AppMode.LIGHT}>
      <RTLContext value={{ isRTL: rtl, direction: rtl ? "rtl" : "ltr" }}>
        <View testID={WIDE_ROOT} style={{ flex: 1, direction: rtl ? "rtl" : "ltr" }}>
          {children}
        </View>
      </RTLContext>
    </TamaguiProvider>
  );
};

/** Every background colour the rendered tree paints. */
const backgrounds = (): string[] => {
  const found: string[] = [];
  const walk = (node: ReturnType<typeof screen.toJSON>) => {
    if (!node) return;
    if (Array.isArray(node)) return node.forEach(walk);
    for (const style of [node.props.style].flat(Infinity)) {
      if (style?.backgroundColor) found.push(style.backgroundColor);
    }
    node.children?.forEach((child) => typeof child !== "string" && walk(child));
  };
  walk(screen.toJSON());
  return found;
};

const renderTabs = () =>
  renderRouter(
    {
      [LAYOUT]: () => (
        <>
          <Slot />
          <Pathname />
        </>
      ),
      [`${TAB_GROUP}/${LAYOUT}`]: TabsLayout,
      // A route for each declared tab; Today and Tools carry what the tests read.
      ...Object.fromEntries(TAB_ROUTES.map((name) => [`${TAB_GROUP}/${name}`, () => null])),
      [BACK_DESTINATION.HOME.route]: TodayStandIn,
      [BACK_DESTINATION.TOOLS.route]: ToolsScreen,
    },
    {
      initialUrl: "/",
      wrapper: ModeTheme,
    }
  );

describe("tabs layout", () => {
  beforeEach(() => {
    toolsMounts = 0;
    useAppStore.setState({ mode: AppMode.LIGHT, locale: AppLocale.EN });
    useQuranStore.setState({ readerActive: false });
  });

  // A new appearance restyles the tabs in place; rebuilding them reran every screen.
  it("remounts no tab screen when the appearance changes", async () => {
    await renderTabs();
    await act(() => router.navigate(BACK_DESTINATION.TOOLS.href));
    const mounted = toolsMounts;

    await act(() => useAppStore.setState({ mode: AppMode.DARK }));

    expect(toolsMounts).toBe(mounted);
    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.TOOLS.href)
    );
  });

  it("paints the tab bar in the new appearance's colours", async () => {
    await renderTabs();

    await act(() => useAppStore.setState({ mode: AppMode.DARK }));

    expect(backgrounds()).toContain(config.themes.dark.bar.val);
    expect(backgrounds()).not.toContain(config.themes.light.bar.val);
  });

  // Today turns dark for a city at night; the bar lies over that page alone.
  it("paints the tab bar for the city Today shows", async () => {
    jest.useFakeTimers({ now: new Date("2026-09-23T19:40:00.000Z") });
    useAppStore.setState({ mode: AppMode.SYSTEM });
    keepPlaces(DUBAI_PLACE);
    await renderTabs();
    expect(backgrounds()).toContain(config.themes.light.bar.val);

    await act(() => useSavedPlacesStore.getState().show(DUBAI_PLACE.id));
    expect(backgrounds()).toContain(config.themes.dark.bar.val);

    await act(() => router.navigate(BACK_DESTINATION.TOOLS.href));
    expect(backgrounds()).toContain(config.themes.light.bar.val);
    keepPlaces();
    jest.useRealTimers();
  });

  const tabNames = () => screen.queryAllByRole("tab").map((node) => node.props.accessibilityLabel);

  // Settings sits under More; the bar keeps the four places a day is spent in.
  it("offers Today, Quran, Athkar and More, in that order", async () => {
    await renderTabs();

    expect(tabNames()).toEqual([
      i18n.t("a11y.tab.home"),
      i18n.t("a11y.tab.quran"),
      i18n.t("a11y.tab.athkar"),
      i18n.t("a11y.tab.tools"),
    ]);
  });

  it("gives every tab a role, a name and a 44pt target", async () => {
    await renderTabs();

    expect(controlProblems()).toEqual([]);
  });

  it("drops Athkar where the locale has none", async () => {
    useAppStore.setState({ locale: AppLocale.MS });
    await renderTabs();

    expect(tabNames()).not.toContain(i18n.t("a11y.tab.athkar"));
    expect(tabNames()).toHaveLength(3);
  });

  it("marks the open tab selected", async () => {
    await renderTabs();

    expect(screen.getByRole("tab", { name: i18n.t("a11y.tab.home"), selected: true })).toBeTruthy();
    expect(screen.getAllByRole("tab", { selected: false })).toHaveLength(3);
  });

  it("opens a tab when pressed", async () => {
    await renderTabs();

    await userEvent.setup().press(screen.getByRole("tab", { name: i18n.t("a11y.tab.tools") }));

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.TOOLS.href)
    );
  });

  it("reaches every tab the bar hides by link", async () => {
    await renderTabs();

    for (const name of Object.values(HiddenTab)) {
      await act(() => router.navigate(BACK_DESTINATION.TOOLS.href));
      await act(() => router.push(`/${name}`));

      expect(screen.getByTestId("pathname")).toHaveTextContent(`/${name}`);
    }
  });

  // The layout declares one screen for each of TAB_ROUTES.
  it("declares every tab route file", () => {
    const files = readdirSync(join(REPO_ROOT, "src", "app", TAB_GROUP))
      .map((file) => parse(file).name)
      .filter((name) => name !== LAYOUT);

    expect(files.sort()).toEqual([...TAB_ROUTES].sort());
  });

  // Each tab pads its own top, so a tab switch never moves the frame.
  it("wraps each tab in its own top edge", async () => {
    await renderTabs();
    await act(() => router.navigate(BACK_DESTINATION.ATHKAR.href));

    expect(screen.getByTestId(screenTopEdgeId(BACK_DESTINATION.ATHKAR.route))).toBeOnTheScreen();
  });

  // The reader is full screen; the tabs would cover the page.
  it("hides the tabs on the Quran tab", async () => {
    await renderTabs();

    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));

    expect(screen.queryAllByRole("tab")).toEqual([]);
  });

  // An open reader hides the mini player on its own tab only; Listen plays on.
  it("shows the Quran mini player on another tab while the reader is open", async () => {
    useQuranStore.setState({ readerActive: true });
    await renderTabs();

    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));
    expect(screen.queryByTestId(mockMiniPlayerId)).toBeNull();

    await act(() => router.navigate(BACK_DESTINATION.HOME.href));
    expect(screen.getByTestId(mockMiniPlayerId)).toBeOnTheScreen();
  });

  const frameStyle = () =>
    Object.assign({}, ...[screen.getByTestId(TAB_BAR_PART.FRAME).props.style].flat(Infinity));

  // The bar floats on every tab that shows it; content runs under it.
  const FLOATING: [string, Href][] = [
    ["Today", BACK_DESTINATION.HOME.href],
    ["More", BACK_DESTINATION.TOOLS.href],
    ["Athkar", BACK_DESTINATION.ATHKAR.href],
    ...Object.values(HiddenTab).map((name): [string, Href] => [name, `/${name}`]),
  ];
  it.each(FLOATING)("floats the bar over %s", async (_, href) => {
    await renderTabs();
    await act(() => router.navigate(href));

    expect(frameStyle()).toMatchObject({ position: "absolute" });
  });

  // The Quran tab hides the bar, so its mini player sits in the flow.
  it("keeps the frame in the flow on the Quran tab", async () => {
    await renderTabs();
    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));

    expect(frameStyle().position).not.toBe("absolute");
  });

  // The frame spans the screen; only the pill and the players take touches.
  it("passes touches beside the pill to the screen under it", async () => {
    await renderTabs();

    expect(screen.getByTestId(TAB_BAR_PART.FRAME).props.pointerEvents).toBe("box-none");
  });

  it("insets the pill from the screen's edges", async () => {
    await renderTabs();

    expect(
      StyleSheet.flatten(screen.getByTestId(TAB_BAR_ITEM_PART.SLOT).props.style)
    ).toMatchObject({
      marginStart: getTokenValue("$3.5", "space"),
      marginEnd: getTokenValue("$3.5", "space"),
      marginBottom: tabBarEdgeGap({ android: false, insetBottom: 0 }),
    });
  });

  it("hides the pill while a screen covers it, and keeps the frame", async () => {
    await renderTabs();
    expect(screen.getByTestId(TAB_BAR_TRACK)).toBeOnTheScreen();

    let lift = () => {};
    await act(() => {
      lift = useTabBarFrameStore.getState().cover();
    });
    try {
      expect(screen.queryByTestId(TAB_BAR_TRACK)).toBeNull();
      expect(screen.getByTestId(TAB_BAR_PART.FRAME)).toBeOnTheScreen();
    } finally {
      await act(() => lift());
    }
    expect(screen.getByTestId(TAB_BAR_TRACK)).toBeOnTheScreen();
  });

  it("gives a light selection tap when the tab changes, none on the open tab", async () => {
    await renderTabs();
    clearHaptics();

    await userEvent.setup().press(screen.getByRole("tab", { name: i18n.t("a11y.tab.home") }));
    expect(firedHaptics()).toEqual([]);

    await userEvent.setup().press(screen.getByRole("tab", { name: i18n.t("a11y.tab.tools") }));
    expect(firedHaptics()).toEqual([HAPTIC_FEEDBACK.SELECTION]);
  });

  it("tells the screen how much room the floating bar needs", async () => {
    await renderTabs();

    await act(() =>
      fireEvent(screen.getByTestId(TAB_BAR_PART.FRAME), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 92 } },
      })
    );

    expect(screen.getByTestId("inset")).toHaveTextContent("92");
  });

  // The toast lives at the root, outside the tabs, so the bar reports there too.
  it("tells the root how tall the bar is", async () => {
    await renderTabs();

    await act(() =>
      fireEvent(screen.getByTestId(TAB_BAR_PART.FRAME), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 92 } },
      })
    );

    expect(useTabBarFrameStore.getState().height).toBe(92);
  });
});

const INSET_HOOK = /\buseTabBarInset\(/;
const COMPONENT_IMPORT = /from "@\/(components\/[^"]+)"/g;

/** A route file's source and the component files it imports. */
const routeSources = (name: string): string[] => {
  const route = readFileSync(join(REPO_ROOT, "src", "app", TAB_GROUP, `${name}.tsx`), "utf8");
  const imported = [...route.matchAll(COMPONENT_IMPORT)].flatMap(([, path]) =>
    [`${path}.tsx`, `${path}/index.tsx`]
      .map((file) => join(REPO_ROOT, "src", file))
      .filter((file) => existsSync(file))
      .map((file) => readFileSync(file, "utf8"))
  );
  return [route, ...imported];
};

// The bar floats over every tab that shows it, so each one pads past it.
describe("tab content under the floating bar", () => {
  it.each(TAB_ROUTES.filter((name) => name !== OpeningTab.QURAN))(
    "%s leaves room at its foot for the bar",
    (name) => {
      expect(routeSources(name).some((source) => INSET_HOOK.test(source))).toBe(true);
    }
  );
});

describe("tab bar folding", () => {
  beforeEach(async () => {
    useAppStore.setState({ mode: AppMode.LIGHT, locale: AppLocale.EN });
    useQuranStore.setState({ readerActive: false });
    // The jest preset's font scale of 2 would keep the bar open by rule.
    await setWindow(PHONE);
  });

  const roundButton = () =>
    screen.queryByRole("button", { name: i18n.t("a11y.tab.expand"), includeHiddenElements: true });

  it("names the open page in the round button's hint", async () => {
    await renderTabs();

    expect(roundButton()?.props.accessibilityHint).toBe(
      i18n.t("a11y.tab.expandHint", { tab: i18n.t("a11y.tab.home") })
    );
  });

  // Open, only the tabs are reachable; the button waits for the fold.
  it("keeps the round button out of reach while the bar is open", async () => {
    await renderTabs();

    expect(screen.queryByRole("button", { name: i18n.t("a11y.tab.expand") })).toBeNull();
  });

  // A tab off the bar has no tab to fold into.
  it("offers no round button on a tab the bar hides", async () => {
    await renderTabs();

    await act(() => router.navigate(BACK_DESTINATION.TOOLS.href));
    await act(() => router.push(`/${HiddenTab.SETTINGS}`));

    expect(roundButton()).toBeNull();
  });

  it("keeps the mini player in the dock that joins the bar's row", async () => {
    useQuranStore.setState({ readerActive: true });
    await renderTabs();

    const dock = screen.getByTestId(TAB_BAR_ITEM_PART.DOCK);
    expect(screen.getByTestId(mockMiniPlayerId)).toBeOnTheScreen();
    expect(dock).toContainElement(screen.getByTestId(mockMiniPlayerId));
  });

  // With no bar below it, the player takes the page's width, not the bar's.
  it("frees the dock of the bar's width where the bar is hidden", async () => {
    await renderTabs();
    const dockWidth = () =>
      StyleSheet.flatten(screen.getByTestId(TAB_BAR_ITEM_PART.DOCK).parent?.props.style)?.maxWidth;
    expect(dockWidth()).toBeGreaterThan(0);

    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));

    expect(screen.queryByTestId(TAB_BAR_TRACK)).toBeNull();
    expect(dockWidth()).toBeUndefined();
  });

  const reachableButton = () => screen.queryByRole("button", { name: i18n.t("a11y.tab.expand") });

  // A list scrolled far enough folds the bar.
  const fold = () =>
    act(() => {
      mockFold.current?.collapsed.set(true);
      mockFold.current?.progress.set(1);
    });

  it("offers the round button once the bar folds", async () => {
    await renderTabs();
    await fold();

    expect(reachableButton()).toBeOnTheScreen();
  });

  it("opens a folded bar, and keeps it from folding, while the keyboard is up", async () => {
    const listen = jest.spyOn(Keyboard, "addListener");
    await renderTabs();
    await fold();

    expect(mockFold.current?.enabled.get()).toBe(true);
    // iOS reports the keyboard as it starts to rise.
    const shown = listen.mock.calls.filter(([event]) => event === "keyboardWillShow");
    await act(async () => shown.forEach(([, handler]) => handler({} as never)));

    expect(reachableButton()).toBeNull();
    expect(mockFold.current?.progress.get()).toBe(0);
    expect(mockFold.current?.enabled.get()).toBe(false);
    listen.mockRestore();
  });

  it("opens a folded bar on another tab", async () => {
    await renderTabs();
    await fold();

    await act(() => router.navigate(BACK_DESTINATION.TOOLS.href));

    expect(mockFold.current?.progress.get()).toBe(0);
    expect(mockFold.current?.collapsed.get()).toBe(false);
  });
});

// An iPad mini: the bar upright, the rail turned.
const DUO_TURNED = { width: 951, height: 669 };
// Apple's side column's width, as a side inset.
// Apple's side column on the Duo, as its side inset.
const DUO_COLUMN = 84;

const MINI_UPRIGHT = { width: 744, height: 1133 };
const MINI_TURNED = { width: 1133, height: 744 };

const TODAY = "today-stand-in";
const WIDE_ROOT = "wide-root";
const READER = "reader-stand-in";
const COUNTER = "counter-stand-in";
const PAGE_OVER_QURAN = "quran-highlights";
const counterMounts = { count: 0 };

/** A tab screen with state of its own. */
const Counter = () => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    counterMounts.count += 1;
  }, []);
  return (
    <Pressable testID={COUNTER} onPress={() => setCount((value) => value + 1)}>
      <Text>{count}</Text>
    </Pressable>
  );
};

/** The tabs with screens that fill their place; under a stack when asked. */
const renderWide = ({ stack = false }: { stack?: boolean } = {}) =>
  renderRouter(
    {
      [LAYOUT]: stack ? () => <Stack screenOptions={{ headerShown: false }} /> : () => <Slot />,
      [`${TAB_GROUP}/${LAYOUT}`]: TabsLayout,
      ...Object.fromEntries(TAB_ROUTES.map((name) => [`${TAB_GROUP}/${name}`, () => null])),
      [BACK_DESTINATION.HOME.route]: () => (
        <ScreenSky>
          <View testID={TODAY} style={{ flex: 1 }}>
            <PanePair start={<View />} end={<View />} narrow={NARROW.START} />
          </View>
        </ScreenSky>
      ),
      [BACK_DESTINATION.QURAN.route]: () => <View testID={READER} style={{ flex: 1 }} />,
      [BACK_DESTINATION.ATHKAR.route]: Counter,
      [PAGE_OVER_QURAN]: () => <View testID={PAGE_OVER_QURAN} style={{ flex: 1 }} />,
    },
    { initialUrl: "/", wrapper: ModeTheme }
  );

/** The given test ids in tree order, the order a screen reader walks them. */
const treeOrder = (ids: readonly string[]): string[] => {
  const found: string[] = [];
  const walk = (node: ReturnType<typeof screen.toJSON>) => {
    if (!node) return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (ids.includes(node.props.testID)) found.push(node.props.testID);
    node.children?.forEach((child) => typeof child !== "string" && walk(child));
  };
  walk(screen.toJSON());
  return found;
};

describe("tabs on a wide window", () => {
  const IPAD_TURNED = { width: WINDOWS.ipad11.height, height: WINDOWS.ipad11.width };
  const RAIL = getTokenValue("$20", "size");
  const railTabs = () =>
    within(screen.getByTestId(SIDE_RAIL_PART.RAIL))
      .getAllByRole("tab")
      .map((tab) => tab.props.accessibilityLabel);

  beforeEach(() => {
    useAppStore.setState({ mode: AppMode.LIGHT, locale: AppLocale.EN });
    useQuranStore.setState({ readerActive: false });
  });

  afterEach(async () => {
    mockEdge = null;
    direction.rtl = false;
    mockInsets = NO_SAFE_AREA;
    mockHinge = { state: FOLD_STATE.NONE };
    counterMounts.count = 0;
    await setWindow(PHONE);
  });

  it("moves the same tabs to a side rail, with the open one selected", async () => {
    await setWindow(IPAD_TURNED);
    await renderTabs();

    expect(railTabs()).toEqual([
      i18n.t("a11y.tab.home"),
      i18n.t("a11y.tab.quran"),
      i18n.t("a11y.tab.athkar"),
      i18n.t("a11y.tab.tools"),
    ]);
    expect(screen.getByRole("tab", { name: i18n.t("a11y.tab.home"), selected: true })).toBeTruthy();
    expect(screen.queryByTestId(TAB_BAR_TRACK)).toBeNull();
    expect(controlProblems()).toEqual([]);
  });

  it("opens a tab from the rail", async () => {
    await setWindow(IPAD_TURNED);
    await renderTabs();

    await userEvent.setup().press(screen.getByRole("tab", { name: i18n.t("a11y.tab.tools") }));

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.TOOLS.href)
    );
    expect(
      screen.getByRole("tab", { name: i18n.t("a11y.tab.tools"), selected: true })
    ).toBeTruthy();
  });

  it("keeps the floating bar on a phone", async () => {
    await renderTabs();

    expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL)).toBeNull();
    expect(screen.getByTestId(TAB_BAR_TRACK)).toBeOnTheScreen();
  });

  it("shows no rail on the Quran tab", async () => {
    await setWindow(IPAD_TURNED);
    await renderTabs();

    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));

    expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL)).toBeNull();
    expect(screen.queryAllByRole("tab")).toEqual([]);
  });

  it.each([
    { name: "closed", window: WINDOWS.duoOuter },
    { name: "turned", window: { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width } },
  ])("puts the tabs in Apple's side column on the Duo, $name", async ({ window }) => {
    mockEdge = APPLE_EDGE.TRAILING;
    await setWindow(window);
    await renderTabs();

    expect(screen.getByTestId(SIDE_RAIL_PART.COLUMN)).toBeOnTheScreen();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL)).toBeNull();
    expect(screen.queryByTestId(TAB_BAR_TRACK)).toBeNull();
  });

  it("sets the mini player at the foot of the page pane, at most 420 wide", async () => {
    useQuranStore.setState({ readerActive: true });
    await setWindow(IPAD_TURNED);
    await renderTabs();

    const layout = paneLayout({
      width: IPAD_TURNED.width - RAIL,
      insets: { left: 0, right: 0 },
      textScale: 1,
    });
    if (layout.panes !== PANES.TWO) throw new Error("two panes fit beside the rail");
    const place = StyleSheet.flatten(screen.getByTestId(RAIL_PLAYER_ID).props.style);
    expect(place).toMatchObject({
      position: "absolute",
      start: RAIL + layout.lead + layout.start + layout.gap,
      width: layout.end,
    });
    const dock = screen.getByTestId(TAB_BAR_ITEM_PART.DOCK);
    expect(dock).toContainElement(screen.getByTestId(mockMiniPlayerId));
    expect(StyleSheet.flatten(dock.parent?.props.style)?.maxWidth).toBeLessThanOrEqual(
      EXPANDED_WIDTH.TAB_BAR + 2 * getTokenValue("$3.5", "space")
    );
  });

  // The toast sits above the player, which is all the rail leaves at the foot.
  it("tells the root how tall the player is, for the toast", async () => {
    useQuranStore.setState({ readerActive: true });
    await setWindow(IPAD_TURNED);
    await renderTabs();

    await act(() =>
      fireEvent(screen.getByTestId(RAIL_PLAYER_ID), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 420, height: 64 } },
      })
    );

    expect(useTabBarFrameStore.getState().height).toBe(
      64 + tabBarEdgeGap({ android: false, insetBottom: 0 })
    );
    expect(screen.getByTestId("inset")).toHaveTextContent(
      String(64 + tabBarEdgeGap({ android: false, insetBottom: 0 }))
    );
  });
  it("keeps one mini player, its sheet open, across bar, rail and the Quran tab", async () => {
    useQuranStore.setState({ readerActive: false });
    await setWindow(MINI_UPRIGHT);
    await renderTabs();
    expect(screen.getByTestId(TAB_BAR_TRACK)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByTestId(mockMiniPlayerId));
    expect(screen.getByTestId(mockSheetId)).toBeOnTheScreen();
    const mounts = mockPlayerMounts.count;

    await setWindow(MINI_TURNED);
    expect(screen.getByTestId(SIDE_RAIL_PART.RAIL)).toBeOnTheScreen();
    expect(screen.getByTestId(mockSheetId)).toBeOnTheScreen();

    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));
    expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL)).toBeNull();
    expect(screen.getByTestId(mockSheetId)).toBeOnTheScreen();

    await act(() => router.navigate(BACK_DESTINATION.HOME.href));
    await setWindow(MINI_UPRIGHT);
    expect(screen.getByTestId(mockSheetId)).toBeOnTheScreen();
    expect(mockPlayerMounts.count).toBe(mounts);
  });

  it("keeps a tab screen and its state across the rail's threshold", async () => {
    await setWindow(MINI_TURNED);
    await renderWide();
    await act(() => router.navigate(BACK_DESTINATION.ATHKAR.href));
    const press = userEvent.setup();
    await press.press(screen.getByTestId(COUNTER));
    await press.press(screen.getByTestId(COUNTER));

    await setWindow(MINI_UPRIGHT);
    expect(screen.getByTestId(TAB_BAR_TRACK)).toBeOnTheScreen();
    await setWindow(MINI_TURNED);

    expect(screen.getByTestId(SIDE_RAIL_PART.RAIL)).toBeOnTheScreen();
    expect(screen.getByTestId(COUNTER)).toHaveTextContent("2");
    expect(counterMounts.count).toBe(1);
  });

  it.each([AppDirection.LTR, AppDirection.RTL])(
    "lays the rail on the reading start and the screen beside it (%s)",
    async (appDirection) => {
      direction.rtl = appDirection === AppDirection.RTL;
      const { width } = IPAD_TURNED;
      await setWindow(IPAD_TURNED);
      await renderWide();

      const at = await layOutHost(screen.getByTestId(WIDE_ROOT), {
        width,
        direction: appDirection,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const atStart = appDirection === AppDirection.LTR;
      expect(at.span(screen.getByTestId(SIDE_RAIL_PART.RAIL))).toEqual({
        left: atStart ? 0 : width - RAIL,
        width: RAIL,
      });
      expect(at.span(screen.getByTestId(TODAY))).toEqual({
        left: atStart ? RAIL : 0,
        width: width - RAIL,
      });
      // The tabs stand on the screen's own sky.
      const sky = screen.getByTestId(SKY_PART.CANVAS, { includeHiddenElements: true });
      expect(at.span(sky)).toEqual({ left: 0, width });
      // The player stands over the page pane the screen lays out.
      expect(at.span(screen.getByTestId(RAIL_PLAYER_ID))).toEqual(
        at.span(screen.getByTestId(PANE_PART.END))
      );
    }
  );

  // Side tabs at the start are read before the screen, as beside a page.
  it.each([AppDirection.LTR, AppDirection.RTL])(
    "puts the rail before the screen in reading order (%s)",
    async (appDirection) => {
      direction.rtl = appDirection === AppDirection.RTL;
      await setWindow(IPAD_TURNED);
      await renderWide();

      expect(treeOrder([SIDE_RAIL_PART.RAIL, RAIL_PLAYER_ID, TODAY])).toEqual([
        SIDE_RAIL_PART.RAIL,
        RAIL_PLAYER_ID,
        TODAY,
      ]);
    }
  );

  // A sibling earlier in the tree draws and takes touches under the later one.
  it("draws the rail over the screen it is read before", async () => {
    await setWindow(IPAD_TURNED);
    await renderWide();

    const frame = Object.assign(
      {},
      ...[screen.getByTestId(TAB_BAR_PART.FRAME).props.style].flat(Infinity)
    );
    expect(frame.zIndex).toBeGreaterThan(0);
  });

  it.each([
    { edge: APPLE_EDGE.LEADING, first: true },
    { edge: APPLE_EDGE.TRAILING, first: false },
  ] as const)("reads the Duo's $edge column in its place", async ({ edge, first }) => {
    mockEdge = edge;
    await setWindow(WINDOWS.duoOuter);
    await renderWide();

    const order = treeOrder([SIDE_RAIL_PART.COLUMN, TODAY]);
    expect(order).toEqual(first ? [SIDE_RAIL_PART.COLUMN, TODAY] : [TODAY, SIDE_RAIL_PART.COLUMN]);
  });

  it.each([
    { edge: APPLE_EDGE.LEADING, appDirection: AppDirection.LTR, atLeft: true },
    { edge: APPLE_EDGE.LEADING, appDirection: AppDirection.RTL, atLeft: false },
    { edge: APPLE_EDGE.TRAILING, appDirection: AppDirection.LTR, atLeft: false },
    { edge: APPLE_EDGE.TRAILING, appDirection: AppDirection.RTL, atLeft: true },
  ] as const)(
    "puts the Duo's tabs on Apple's $edge side ($appDirection)",
    async ({ edge, appDirection, atLeft }) => {
      mockEdge = edge;
      direction.rtl = appDirection === AppDirection.RTL;
      const { width } = WINDOWS.duoOuter;
      await setWindow(WINDOWS.duoOuter);
      await renderWide();

      const at = await layOutHost(screen.getByTestId(WIDE_ROOT), {
        width,
        direction: appDirection,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const column = at.span(screen.getByTestId(SIDE_RAIL_PART.COLUMN));
      expect(column.left).toBe(atLeft ? 0 : width - column.width);
      const today = at.span(screen.getByTestId(TODAY));
      expect(today).toEqual({ left: atLeft ? column.width : 0, width: width - column.width });
    }
  );

  // The tabs fill Apple's column, its side inset, and take no more of the screen.
  it.each([
    { edge: APPLE_EDGE.LEADING, appDirection: AppDirection.LTR, atLeft: true },
    { edge: APPLE_EDGE.TRAILING, appDirection: AppDirection.LTR, atLeft: false },
    { edge: APPLE_EDGE.LEADING, appDirection: AppDirection.RTL, atLeft: false },
    { edge: APPLE_EDGE.TRAILING, appDirection: AppDirection.RTL, atLeft: true },
    // An app in Arabic on a phone in English: the column keeps the phone's side.
    { edge: APPLE_EDGE.TRAILING, appDirection: AppDirection.RTL, atLeft: false },
  ] as const)(
    "puts the Duo's tabs in Apple's $edge inset, below its clock ($appDirection, left: $atLeft)",
    async ({ edge, appDirection, atLeft }) => {
      const { width } = DUO_TURNED;
      mockEdge = edge;
      direction.rtl = appDirection === AppDirection.RTL;
      mockInsets = { ...NO_SAFE_AREA, [atLeft ? "left" : "right"]: DUO_COLUMN };
      await setWindow(DUO_TURNED);
      await renderWide();

      const at = await layOutHost(screen.getByTestId(WIDE_ROOT), {
        width,
        direction: appDirection,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const column = at.span(screen.getByTestId(SIDE_RAIL_PART.COLUMN));
      expect(column).toEqual({ left: atLeft ? 0 : width - DUO_COLUMN, width: DUO_COLUMN });
      expect(screen.getByTestId(SIDE_RAIL_PART.COLUMN)).toHaveStyle({
        paddingTop: COLUMN_TABS_TOP,
      });
      // Every tab stays inside the column, so none spills over the screen.
      for (const tab of screen.getAllByTestId(SIDE_RAIL_PART.TAB)) {
        const span = at.span(tab);
        expect(span.left).toBeGreaterThanOrEqual(column.left);
        expect(span.left + span.width).toBeLessThanOrEqual(column.left + column.width);
      }
      expect(at.span(screen.getByTestId(TODAY))).toEqual({
        left: atLeft ? DUO_COLUMN : 0,
        width: width - DUO_COLUMN,
      });
      expect(at.span(screen.getByTestId(RAIL_PLAYER_ID))).toEqual(
        at.span(screen.getByTestId(PANE_PART.END))
      );
    }
  );

  it("keeps the bar on the Duo's hinge with no inset reported for the column", async () => {
    mockEdge = APPLE_EDGE.LEADING;
    mockHinge = {
      state: FOLD_STATE.FLAT,
      band: { axis: FOLD_AXIS.VERTICAL, start: 455.5, size: 40 },
    };
    await setWindow(DUO_TURNED);
    await renderWide();

    expect(screen.getByTestId(TAB_BAR_TRACK)).toBeOnTheScreen();
    expect(screen.queryByTestId(SIDE_RAIL_PART.COLUMN)).toBeNull();
  });

  it("keeps the tabs in Apple's column on the Duo's hinge, and the player in the end pane", async () => {
    const { width } = DUO_TURNED;
    mockEdge = APPLE_EDGE.LEADING;
    mockInsets = { ...NO_SAFE_AREA, left: DUO_COLUMN };
    mockHinge = {
      state: FOLD_STATE.FLAT,
      band: { axis: FOLD_AXIS.VERTICAL, start: 455.5 - DUO_COLUMN, size: 40 },
    };
    await setWindow(DUO_TURNED);
    await renderWide();

    expect(screen.queryByTestId(TAB_BAR_TRACK)).toBeNull();
    const at = await layOutHost(screen.getByTestId(WIDE_ROOT), {
      width,
      direction: AppDirection.LTR,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    expect(at.span(screen.getByTestId(SIDE_RAIL_PART.COLUMN))).toEqual({
      left: 0,
      width: DUO_COLUMN,
    });
    // Yoga rounds the hinge's far edge, 495.5, to a whole point.
    expect(at.span(screen.getByTestId(PANE_PART.END)).left).toBe(496);
    expect(at.span(screen.getByTestId(RAIL_PLAYER_ID))).toEqual(
      at.span(screen.getByTestId(PANE_PART.END))
    );
  });

  it("draws no rail and keeps the reader's width when a page opens over Quran", async () => {
    const { width } = IPAD_TURNED;
    await setWindow(IPAD_TURNED);
    await renderWide({ stack: true });
    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));
    const readerSpan = async () =>
      (
        await layOutHost(screen.getByTestId(WIDE_ROOT), {
          width,
          direction: AppDirection.LTR,
          errata: YOGA_ERRATA.REACT_NATIVE,
        })
      ).span(screen.getByTestId(READER, { includeHiddenElements: true }));
    expect(await readerSpan()).toEqual({ left: 0, width });

    await act(() => router.push(`/${PAGE_OVER_QURAN}`));

    expect(screen.getByTestId(PAGE_OVER_QURAN)).toBeOnTheScreen();
    expect(screen.queryByTestId(SIDE_RAIL_PART.RAIL, { includeHiddenElements: true })).toBeNull();
    expect(await readerSpan()).toEqual({ left: 0, width });
  });
});

// Load the app layout before the router test library installs its animation mock.
import { rootScreenLayout } from "@/components/navigation/screen-edge";
import { useLayoutEffect } from "react";
import { Platform, Text } from "react-native";
import { StatusBar, type StatusBarProps } from "expo-status-bar";
import { router, Stack } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { act, renderRouter } from "expo-router/testing-library";
import { Theme } from "tamagui";
import { create } from "zustand";

import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import { ALARM_SCREEN_PATH } from "@/constants/Alarm";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { BRIGHTNESS } from "@/constants/Palette";
import { AppMode, PlatformType, type PlatformTypeValue } from "@/enums/app";
import { renderWithTheme, ThemeProvider, type TestTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

jest.mock("expo-status-bar", () => ({
  ...jest.requireActual("expo-status-bar"),
  StatusBar: jest.fn(() => null),
}));

const LAYOUT = "_layout";
const COMPLETE_ROUTE = ALARM_SCREEN_PATH.COMPLETE.slice(1);
const tabName = (route: string) => route.slice(`${TAB_GROUP}/`.length);

// The app's theme and the reader's branch, as the test sets them.
const useStandIn = create<{ theme: TestTheme; reading: boolean }>(() => ({
  theme: AppMode.LIGHT,
  reading: true,
}));

// Each root route's options, as the native stack receives them.
let seen: Record<string, Record<string, unknown>> = {};

const QuranStandIn = () =>
  useStandIn((s) => s.reading) ? (
    <ScreenStatusBar hidden style={BRIGHTNESS.LIGHT} />
  ) : (
    <Text>version picker</Text>
  );

const RootStandIn = () => (
  <Theme name={useStandIn((s) => s.theme)}>
    <Stack
      screenOptions={{ headerShown: false }}
      screenLayout={(args) => {
        seen[args.route.name] = args.options;
        return rootScreenLayout(args);
      }}
    />
  </Theme>
);

const renderApp = (initialUrl: string) =>
  renderRouter(
    {
      [LAYOUT]: RootStandIn,
      [`${TAB_GROUP}/${LAYOUT}`]: () => (
        <Tabs tabBar={() => null} screenOptions={{ headerShown: false }}>
          <Tabs.Screen name={tabName(BACK_DESTINATION.HOME.route)} />
          <Tabs.Screen name={tabName(BACK_DESTINATION.QURAN.route)} />
        </Tabs>
      ),
      [BACK_DESTINATION.HOME.route]: () => <Text>home</Text>,
      [BACK_DESTINATION.QURAN.route]: QuranStandIn,
      [COMPLETE_ROUTE]: () => <ScreenStatusBar style={BRIGHTNESS.LIGHT} />,
    },
    { initialUrl, wrapper: ThemeProvider }
  );

const tabsBar = () => {
  const { statusBarStyle, statusBarHidden } = seen[TAB_GROUP];
  return { statusBarStyle, statusBarHidden };
};
const READER_BAR = { statusBarStyle: BRIGHTNESS.LIGHT, statusBarHidden: true };
// Dark content on the light theme, light content on the dark one.
const LIGHT_THEME_BAR = { statusBarStyle: BRIGHTNESS.DARK, statusBarHidden: false };
const DARK_THEME_BAR = { statusBarStyle: BRIGHTNESS.LIGHT, statusBarHidden: false };

const originalOS = Platform.OS;
const setPlatform = (os: PlatformTypeValue | typeof Platform.OS) =>
  Object.defineProperty(Platform, "OS", { configurable: true, get: () => os });

beforeEach(() => {
  seen = {};
  useStandIn.setState({ theme: AppMode.LIGHT, reading: true });
  jest.mocked(StatusBar).mockClear();
});
afterEach(() => setPlatform(originalOS));

describe("ScreenStatusBar on iOS", () => {
  beforeEach(() => setPlatform(PlatformType.IOS));

  it("sets the reader's bar on the tabs' route in the root stack", async () => {
    await renderApp(BACK_DESTINATION.QURAN.href);

    expect(tabsBar()).toEqual(READER_BAR);
  });

  it("shows the theme's bar once the reader goes away", async () => {
    await renderApp(BACK_DESTINATION.QURAN.href);

    await act(() => useStandIn.setState({ reading: false }));

    expect(tabsBar()).toEqual(LIGHT_THEME_BAR);
  });

  it("gives the other tabs the theme's bar, and takes it back on return", async () => {
    await renderApp(BACK_DESTINATION.QURAN.href);

    await act(() => router.navigate(BACK_DESTINATION.HOME.href));
    expect(tabsBar()).toEqual(LIGHT_THEME_BAR);

    await act(() => router.navigate(BACK_DESTINATION.QURAN.href));
    expect(tabsBar()).toEqual(READER_BAR);
  });

  it("follows a theme change made after the reader went away", async () => {
    await renderApp(BACK_DESTINATION.QURAN.href);
    await act(() => useStandIn.setState({ reading: false }));

    await act(() => useStandIn.setState({ theme: AppMode.DARK }));

    expect(tabsBar()).toEqual(DARK_THEME_BAR);
  });

  it("follows a theme change on another tab after the reader set the bar", async () => {
    await renderApp(BACK_DESTINATION.QURAN.href);
    await act(() => router.navigate(BACK_DESTINATION.HOME.href));

    await act(() => useStandIn.setState({ theme: AppMode.DARK }));

    expect(tabsBar()).toEqual(DARK_THEME_BAR);
  });

  it("sets a screen's own bar on its own route, leaving the tabs to the theme", async () => {
    await renderApp(BACK_DESTINATION.HOME.href);

    await act(() => router.push(ALARM_SCREEN_PATH.COMPLETE));

    expect(seen[COMPLETE_ROUTE]).toMatchObject({
      statusBarStyle: BRIGHTNESS.LIGHT,
      statusBarHidden: false,
    });
    expect(tabsBar()).toEqual(LIGHT_THEME_BAR);
  });

  it("sets the RN bar too, which a modal over the screen reads", async () => {
    await renderApp(BACK_DESTINATION.QURAN.href);

    expect(jest.mocked(StatusBar).mock.lastCall?.[0]).toMatchObject({
      hidden: true,
      style: BRIGHTNESS.LIGHT,
    });
  });
});

describe("ScreenStatusBar on Android", () => {
  beforeEach(() => setPlatform(PlatformType.ANDROID));

  it("drives the bar through StatusBar and sets no screen option", async () => {
    await renderApp(BACK_DESTINATION.QURAN.href);

    expect(tabsBar()).toEqual({ statusBarStyle: undefined, statusBarHidden: undefined });
    expect(jest.mocked(StatusBar).mock.lastCall?.[0]).toMatchObject({
      hidden: true,
      style: BRIGHTNESS.LIGHT,
    });
  });

  // The tabs keep the reader mounted; the bar it hid belongs to the next screen.
  it.each([
    {
      over: "another tab",
      leave: () => router.navigate(BACK_DESTINATION.HOME.href),
      back: () => router.navigate(BACK_DESTINATION.QURAN.href),
    },
    {
      over: "a page over the tabs",
      leave: () => router.push(ALARM_SCREEN_PATH.COMPLETE),
      back: () => router.back(),
    },
  ])("gives the bar back to $over, and takes it again on return", async ({ leave, back }) => {
    const live = new Set<StatusBarProps>();
    jest.mocked(StatusBar).mockImplementation((props) => {
      useLayoutEffect(() => {
        live.add(props);
        return () => void live.delete(props);
      });
      return <></>;
    });
    const hides = () => [...live].some((props) => props.hidden);
    await renderApp(BACK_DESTINATION.QURAN.href);
    expect(hides()).toBe(true);

    await act(() => leave());
    expect(hides()).toBe(false);

    await act(() => back());
    expect(hides()).toBe(true);
    jest.mocked(StatusBar).mockImplementation(() => <></>);
  });
});

describe("ScreenStatusBar without a style", () => {
  it.each([
    [AppMode.LIGHT, BRIGHTNESS.DARK],
    [AppMode.DARK, BRIGHTNESS.LIGHT],
  ] as const)("gives the %s theme's bar", async (theme, style) => {
    await renderWithTheme(<ScreenStatusBar />, { theme });

    expect(jest.mocked(StatusBar).mock.lastCall?.[0]).toMatchObject({ style });
  });
});

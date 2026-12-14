import type { ReactElement } from "react";
import { Platform } from "react-native";
import { act } from "@testing-library/react-native";
import { StatusBar } from "expo-status-bar";
import { NavigationContext } from "expo-router/react-navigation";

import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import { BRIGHTNESS } from "@/constants/Palette";
import { AppMode, PlatformType } from "@/enums/app";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";

jest.mock("expo-status-bar", () => ({ StatusBar: jest.fn(() => null) }));

type NavEvent = "focus" | "blur";

type FakeNavigation = {
  setOptions: jest.Mock;
  getState: () => { type: string };
  getParent: () => FakeNavigation | undefined;
  isFocused: () => boolean;
  addListener: (event: NavEvent, fn: () => void) => () => void;
  fire: (event: NavEvent) => void;
};

/** A route's navigation: its navigator's type, focus and listeners. */
const fakeNavigation = (type: string, parent?: FakeNavigation): FakeNavigation => {
  const listeners: Record<NavEvent, Set<() => void>> = { focus: new Set(), blur: new Set() };
  let focused = true;
  return {
    setOptions: jest.fn(),
    getState: () => ({ type }),
    getParent: () => parent,
    isFocused: () => focused,
    addListener: (event: NavEvent, fn: () => void) => {
      listeners[event].add(fn);
      return () => {
        listeners[event].delete(fn);
      };
    },
    fire: (event: NavEvent) => {
      focused = event === "focus";
      listeners[event].forEach((fn) => fn());
    },
  };
};

const inRoute = (navigation: FakeNavigation, ui: ReactElement) => (
  <NavigationContext.Provider value={navigation as never}>{ui}</NavigationContext.Provider>
);

const show = (navigation: FakeNavigation, ui: ReactElement, theme: TestTheme = AppMode.LIGHT) =>
  renderWithTheme(inRoute(navigation, ui), { theme });

const READER_BAR = { statusBarStyle: BRIGHTNESS.LIGHT, statusBarAnimation: "fade" };
const LIGHT_THEME_BAR = { statusBarStyle: BRIGHTNESS.DARK, statusBarHidden: false };

const originalOS = Platform.OS;
afterEach(() => {
  Platform.OS = originalOS;
});

describe("ScreenStatusBar on iOS", () => {
  beforeEach(() => {
    Platform.OS = PlatformType.IOS;
  });

  it("sets a tab's bar on its route in the root stack", async () => {
    const stack = fakeNavigation("stack");
    const tab = fakeNavigation("tab", stack);

    await show(tab, <ScreenStatusBar hidden style={BRIGHTNESS.LIGHT} />);

    expect(stack.setOptions).toHaveBeenLastCalledWith({ ...READER_BAR, statusBarHidden: true });
    expect(tab.setOptions).not.toHaveBeenCalled();
  });

  it("shows the bar again when the screen hides no longer", async () => {
    const stack = fakeNavigation("stack");
    const tab = fakeNavigation("tab", stack);
    const view = await show(tab, <ScreenStatusBar hidden style={BRIGHTNESS.LIGHT} />);

    await view.rerender(inRoute(tab, <ScreenStatusBar style={BRIGHTNESS.LIGHT} />));

    expect(stack.setOptions).toHaveBeenLastCalledWith({ ...READER_BAR, statusBarHidden: false });
  });

  it("gives the other tabs the theme's bar, and takes it back on return", async () => {
    const stack = fakeNavigation("stack");
    const tab = fakeNavigation("tab", stack);
    await show(tab, <ScreenStatusBar hidden style={BRIGHTNESS.LIGHT} />);

    await act(async () => tab.fire("blur"));
    expect(stack.setOptions).toHaveBeenLastCalledWith(LIGHT_THEME_BAR);

    await act(async () => tab.fire("focus"));
    expect(stack.setOptions).toHaveBeenLastCalledWith({ ...READER_BAR, statusBarHidden: true });
  });

  it("follows the dark theme when it gives the bar back", async () => {
    const stack = fakeNavigation("stack");
    const tab = fakeNavigation("tab", stack);
    await show(tab, <ScreenStatusBar hidden style={BRIGHTNESS.DARK} />, AppMode.DARK);

    await act(async () => tab.fire("blur"));

    expect(stack.setOptions).toHaveBeenLastCalledWith({
      statusBarStyle: BRIGHTNESS.LIGHT,
      statusBarHidden: false,
    });
  });

  it("gives the bar back when the screen goes away", async () => {
    const stack = fakeNavigation("stack");
    const view = await show(stack, <ScreenStatusBar hidden style={BRIGHTNESS.LIGHT} />);

    await view.unmount();

    expect(stack.setOptions).toHaveBeenLastCalledWith(LIGHT_THEME_BAR);
  });

  it("keeps the RN bar for a modal opened over the screen", async () => {
    await show(fakeNavigation("stack"), <ScreenStatusBar hidden style={BRIGHTNESS.LIGHT} />);

    expect(jest.mocked(StatusBar).mock.lastCall?.[0]).toMatchObject({
      hidden: true,
      style: BRIGHTNESS.LIGHT,
    });
  });
});

describe("ScreenStatusBar on Android", () => {
  beforeEach(() => {
    Platform.OS = PlatformType.ANDROID;
  });

  it("drives the bar through StatusBar and sets no screen option", async () => {
    const stack = fakeNavigation("stack");
    const tab = fakeNavigation("tab", stack);

    await show(tab, <ScreenStatusBar hidden style={BRIGHTNESS.LIGHT} />);

    expect(stack.setOptions).not.toHaveBeenCalled();
    expect(jest.mocked(StatusBar).mock.lastCall?.[0]).toMatchObject({
      hidden: true,
      style: BRIGHTNESS.LIGHT,
    });
  });
});

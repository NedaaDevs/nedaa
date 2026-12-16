import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import {
  AppState,
  Platform,
  processColor,
  StyleSheet,
  Text,
  type AppStateStatus,
} from "react-native";
import * as SplashScreen from "expo-splash-screen";

import { SplashHandover } from "@/components/splash/SplashHandover";
import { ALARM_SCREEN_PATH } from "@/constants/Alarm";
import { NATIVE_SCHEME, type NativeScheme } from "@/constants/Appearance";
import { APP_STATE } from "@/constants/AppState";
import { BRIGHTNESS } from "@/constants/Palette";
import { PHASE } from "@/constants/Phase";
import {
  SPLASH_EXIT,
  SPLASH_GROUND,
  SPLASH_LOGO_SIZE,
  SPLASH_MARK,
  SPLASH_PART,
  SPLASH_REVEAL,
} from "@/constants/Splash";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { TASK_TRIAL_PATH } from "@/constants/WakeTaskShell";
import { PlatformType } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { drawFrame } from "@/test-helpers/reanimatedMock";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockPath = "/";
const mockUsePathname = jest.fn(() => mockPath);
jest.mock("expo-router", () => ({ usePathname: () => mockUsePathname() }));
jest.mock("expo-splash-screen", () => ({ setOptions: jest.fn(), hideAsync: jest.fn() }));
const mockCoverRenders = jest.fn();
jest.mock("@/components/splash/SplashCover", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const { SplashCover } = jest.requireActual<typeof import("@/components/splash/SplashCover")>(
    "@/components/splash/SplashCover"
  );
  return {
    SplashCover: (props: Parameters<typeof SplashCover>[0]) => {
      mockCoverRenders();
      return createElement(SplashCover, props);
    },
  };
});
let mockReduceMotion: boolean | undefined = false;
jest.mock("@/hooks/useReducedMotion", () => ({ reducedMotionNow: () => mockReduceMotion }));
let mockScreenshotMode = false;
jest.mock("@/screenshot-mode/flag", () => ({
  get IS_SCREENSHOT_MODE() {
    return mockScreenshotMode;
  },
}));
let mockCold = true;
jest.mock("@/utils/coldStart", () => ({
  isColdStart: () => mockCold,
  endColdStart: () => {
    mockCold = false;
  },
}));
let mockScheme: NativeScheme = NATIVE_SCHEME.LIGHT;
jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: () => mockScheme,
}));

const HOME_PATH = "/";
const UNDER = "Today";
const App = ({ fromIcon = true, phase = PHASE.DAY }: Partial<LaunchProps>) => (
  <>
    <Text>{UNDER}</Text>
    <SplashHandover fromIcon={fromIcon} phase={phase} />
  </>
);
type LaunchProps = Parameters<typeof SplashHandover>[0];

const hidden = { includeHiddenElements: true };
const cover = () => screen.queryByTestId(SPLASH_PART.COVER, hidden);
const part = (id: string) => screen.getByTestId(id, hidden);
const styleOf = (id: string) => StyleSheet.flatten(part(id).props.style);
const layOut = () => fireEvent(part(SPLASH_PART.COVER), "layout");

const FRAME_MS = 10;
/** Draws steady frames for this long, as the UI thread does. */
const play = (ms: number) =>
  act(async () => {
    for (let at = 0; at < ms; at += FRAME_MS) drawFrame(FRAME_MS);
  });
const lift = (id: string) => -styleOf(id).transform[0].translateY;

// React Native's jest stub makes this property a function.
const CURRENT_STATE = Object.getOwnPropertyDescriptor(AppState, "currentState");
const setAppState = (state: AppStateStatus) =>
  Object.defineProperty(AppState, "currentState", { configurable: true, value: state });
afterAll(() => {
  if (CURRENT_STATE) Object.defineProperty(AppState, "currentState", CURRENT_STATE);
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPath = HOME_PATH;
  mockReduceMotion = false;
  mockCold = true;
  mockScreenshotMode = false;
  mockScheme = NATIVE_SCHEME.LIGHT;
  setAppState(APP_STATE.ACTIVE);
  useAppStore.setState({ isFirstRun: false, upgradePath: UPGRADE_PATH_STATE.DONE });
});
afterEach(() => jest.restoreAllMocks());

describe("SplashHandover on a start from the icon", () => {
  it.each([
    [NATIVE_SCHEME.LIGHT, SPLASH_GROUND[BRIGHTNESS.LIGHT], SPLASH_MARK[BRIGHTNESS.LIGHT]],
    [NATIVE_SCHEME.DARK, SPLASH_GROUND[BRIGHTNESS.DARK], SPLASH_MARK[BRIGHTNESS.DARK]],
  ])("mounts as the still %s splash", async (scheme, ground, mark) => {
    mockScheme = scheme;
    await render(<App />);

    expect(styleOf(SPLASH_PART.COVER)).toMatchObject({
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: "center",
      justifyContent: "center",
    });
    expect(styleOf(SPLASH_PART.GROUND)).toMatchObject({ opacity: 1 });
    const panel = styleOf(SPLASH_PART.GROUND_EDGE);
    expect(panel.transform[0].translateY).toBeCloseTo(0);
    expect(panel.experimental_backgroundImage).toContain(`${ground}FF`);
    expect(styleOf(SPLASH_PART.LOGO)).toMatchObject({
      width: SPLASH_LOGO_SIZE,
      height: SPLASH_LOGO_SIZE,
    });
    expect(part(SPLASH_PART.MARK).props.fill).toMatchObject({ payload: processColor(mark) });
  });

  it("keeps the native splash until the cover is laid out, then cuts it", async () => {
    await render(<App />);
    await play(SPLASH_REVEAL.RISE_MS);
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    expect(lift(SPLASH_PART.GROUND_EDGE)).toBeCloseTo(0);

    await layOut();

    expect(SplashScreen.setOptions).toHaveBeenLastCalledWith(SPLASH_EXIT.CUT);
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it("lifts the mask clear of the logo, then the ground clear of the app", async () => {
    await render(<App />);
    await layOut();

    await play(SPLASH_REVEAL.DISSOLVE_MS);
    expect(lift(SPLASH_PART.MARK_EDGE)).toBe(styleOf(SPLASH_PART.MARK_EDGE).height);
    expect(lift(SPLASH_PART.GROUND_EDGE)).toBeLessThan(styleOf(SPLASH_PART.GROUND_EDGE).height);

    await play(SPLASH_REVEAL.RISE_MS - SPLASH_REVEAL.DISSOLVE_MS - FRAME_MS);
    expect(styleOf(SPLASH_PART.GROUND).opacity).toBeLessThan(0.1);
    expect(cover()).not.toBeNull();
  });

  // The app's first screen mounts in one long frame, right as the motion begins.
  it("holds its place through a frame that takes as long as the motion", async () => {
    await render(<App />);
    await layOut();
    await act(async () => drawFrame(null));
    expect(lift(SPLASH_PART.GROUND_EDGE)).toBeCloseTo(0);
    await act(async () => drawFrame(SPLASH_REVEAL.RISE_MS));

    expect(cover()).not.toBeNull();
    const height = styleOf(SPLASH_PART.GROUND_EDGE).height;
    expect(lift(SPLASH_PART.GROUND_EDGE) / height).toBeLessThan(0.2);
  });

  it("starts once, however often the window changes size", async () => {
    await render(<App />);
    await layOut();
    await play(SPLASH_REVEAL.RISE_MS / 2);
    await layOut();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);

    await play(SPLASH_REVEAL.RISE_MS / 2);
    expect(cover()).toBeNull();
  });

  it("leaves the app alone under it and takes no touch or reader focus", async () => {
    await render(<App />);

    expect(screen.getByText(UNDER)).toBeOnTheScreen();
    expect(part(SPLASH_PART.COVER).props).toMatchObject({
      pointerEvents: "none",
      accessibilityElementsHidden: true,
      importantForAccessibility: "no-hide-descendants",
    });
  });

  it("removes itself when the motion ends", async () => {
    await render(<App />);
    await layOut();
    expect(cover()).not.toBeNull();

    await play(SPLASH_REVEAL.RISE_MS);

    expect(cover()).toBeNull();
    expect(screen.getByText(UNDER)).toBeOnTheScreen();
  });

  it("plays while iOS still calls the opening app inactive", async () => {
    setAppState(APP_STATE.INACTIVE);
    await render(<App />);

    expect(cover()).not.toBeNull();
  });

  it("keeps playing when the launch facts change under it", async () => {
    const view = await render(<App />);
    await view.rerender(<App phase={PHASE.DAWN} fromIcon={false} />);

    expect(cover()).not.toBeNull();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  });

  it.each(Object.values(ALARM_SCREEN_PATH))(
    "drops the cover for good as %s opens over the motion",
    async (path) => {
      const view = await render(<App />);
      await layOut();
      await play(SPLASH_REVEAL.RISE_MS / 2);
      expect(cover()).not.toBeNull();

      mockPath = path;
      await view.rerender(<App />);
      expect(cover()).toBeNull();
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);

      mockPath = HOME_PATH;
      await view.rerender(<App />);
      expect(cover()).toBeNull();
    }
  );

  it.each(Object.values(ALARM_SCREEN_PATH))(
    "never mounts the cover when %s is the first screen",
    async (path) => {
      mockPath = path;
      await render(<App />);

      expect(mockCoverRenders).not.toHaveBeenCalled();
      expect(cover()).toBeNull();
      expect(SplashScreen.setOptions).toHaveBeenLastCalledWith(SPLASH_EXIT.FADE);
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    }
  );

  // The handover stays mounted for the life of the app.
  it("stops following the route once the motion ends", async () => {
    const view = await render(<App />);
    expect(mockUsePathname).toHaveBeenCalled();
    await layOut();
    await play(SPLASH_REVEAL.RISE_MS);
    mockUsePathname.mockClear();

    await view.rerender(<App phase={PHASE.DAWN} />);

    expect(mockUsePathname).not.toHaveBeenCalled();
  });

  // Only a laid-out cover cuts the native splash, and this one never is.
  it("fades the native splash when an alarm screen opens before the cover is laid out", async () => {
    const view = await render(<App />);
    mockPath = ALARM_SCREEN_PATH.RING;
    await view.rerender(<App />);

    expect(cover()).toBeNull();
    expect(SplashScreen.setOptions).toHaveBeenLastCalledWith(SPLASH_EXIT.FADE);
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it.each(["/settings/alarm/fajr", TASK_TRIAL_PATH])(
    "keeps the cover as %s opens",
    async (path) => {
      const view = await render(<App />);
      mockPath = path;
      await view.rerender(<App />);

      expect(cover()).not.toBeNull();
    }
  );
});

// The sky that rises is the app's own, uncovered; a copy here could differ.
it("draws no sky of its own", () => {
  const folder = join(__dirname, "..");
  const sources = readdirSync(folder).filter((name) => name.endsWith(".tsx"));

  expect(sources).not.toHaveLength(0);
  for (const name of sources) {
    expect(readFileSync(join(folder, name), "utf8")).not.toMatch(/sky-background|@\/utils\/sky\b/);
  }
});

describe("SplashHandover follows the native splash's theme", () => {
  // iOS redraws the splash view when the app pins its own theme before the cut.
  it.each([
    [PlatformType.IOS, SPLASH_MARK[BRIGHTNESS.DARK]],
    [PlatformType.ANDROID, SPLASH_MARK[BRIGHTNESS.LIGHT]],
  ])("after the app pins dark on a light %s phone", async (os, mark) => {
    jest.replaceProperty(Platform, "OS", os);
    const view = await render(<App />);
    mockScheme = NATIVE_SCHEME.DARK;
    await view.rerender(<App />);

    expect(part(SPLASH_PART.MARK).props.fill).toMatchObject({ payload: processColor(mark) });
  });
});

describe("SplashHandover on any other start", () => {
  const expectOnlyTheFade = () => {
    expect(cover()).toBeNull();
    expect(SplashScreen.setOptions).toHaveBeenLastCalledWith(SPLASH_EXIT.FADE);
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  };

  it.each<[string, () => void]>([
    ["Reduce Motion", () => (mockReduceMotion = true)],
    ["a Reduce Motion setting not read yet", () => (mockReduceMotion = undefined)],
    ["screenshot mode", () => (mockScreenshotMode = true)],
    ["a warm return", () => (mockCold = false)],
    ["the first run", () => useAppStore.setState({ isFirstRun: true })],
    ["the upgrade path", () => useAppStore.setState({ upgradePath: UPGRADE_PATH_STATE.PENDING })],
    ["a start in the background", () => setAppState(APP_STATE.BACKGROUND)],
  ])("fades the native splash, with no cover, under %s", async (_name, arrange) => {
    arrange();
    await render(<App />);
    expectOnlyTheFade();
  });

  it("fades the native splash, with no cover, for an alert or a link", async () => {
    await render(<App fromIcon={false} />);
    expectOnlyTheFade();
  });

  it("fades the native splash while the sky is not known, and adds no cover once it is", async () => {
    const view = await render(<SplashHandover fromIcon phase={undefined} />);
    expectOnlyTheFade();

    await view.rerender(<SplashHandover fromIcon phase={PHASE.DAY} />);
    expectOnlyTheFade();
  });

  it("plays once in a process", async () => {
    const view = await render(<App />);
    await view.unmount();
    await render(<App />);
    expectOnlyTheFade();
  });
});

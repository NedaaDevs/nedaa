import { existsSync } from "fs";
import { join } from "path";
import type { ReactNode } from "react";
import { act, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import type { EdgeInsets } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";

import RootLayout from "@/app/_layout";
import { rootScreenLayout } from "@/components/navigation/screen-edge";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { ROOT_FRAME_ID } from "@/constants/Navigation";
import { PHASE, type Phase } from "@/constants/Phase";
import { SPLASH_EXIT, SPLASH_PART } from "@/constants/Splash";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { ONBOARDING_PATH, type OnboardingPath } from "@/constants/Onboarding";
import { AppDirection, AppLocale } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { PHONE_APP_PAIRS, drawnSides, onPhone } from "@/test-helpers/nativeSurface";
import { FOLD_AXIS, FOLD_STATE } from "@/constants/Fold";
import type { Fold } from "@/hooks/useFold";
import {
  CAMERA,
  division,
  regionsMock,
  reportRegions,
  resetRegions,
} from "@/test-helpers/reservedRegionsMock";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { installCrashHandler } from "@/utils/crashHandler";

const passThrough = ({ children }: { children?: ReactNode }) => children;

// Read before any test renders or clears the mocks.
const crashHandlerInstallsAtLoad = jest.mocked(installCrashHandler).mock.calls.length;

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-splash-screen", () => ({
  setOptions: jest.fn(),
  preventAutoHideAsync: jest.fn(),
  hideAsync: jest.fn(),
}));
let mockSegments: string[] = [];
jest.mock("expo-router", () => {
  const Screen = () => null;
  const Stack = Object.assign(
    ({
      screenLayout,
      screenOptions,
      children,
    }: {
      screenLayout?: unknown;
      screenOptions?: unknown;
      children?: ReactNode;
    }) => {
      const { Children, isValidElement } = jest.requireActual<typeof import("react")>("react");
      mockSeen.screenLayout = screenLayout;
      mockSeen.screenOptions = screenOptions;
      mockSeen.screens = Children.toArray(children)
        .filter(isValidElement)
        .map(({ props }) => props as ScreenProps);
      return null;
    },
    { Screen }
  );
  return {
    Stack,
    useSegments: () => mockSegments,
    usePathname: () => `/${mockSegments.join("/")}`,
  };
});
let mockInsets: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@/tasks/backgroundRefresh", () => ({}));
jest.mock("@/config/fonts", () => ({ useLoadFonts: () => [true, null] }));
jest.mock("@/hooks/usePreferencesHydrated", () => ({ usePreferencesHydrated: () => true }));
jest.mock("@/hooks/useInitialSetup", () => ({ useInitialSetup: jest.fn() }));
jest.mock("@/hooks/usePlaceNameRefresh", () => ({ usePlaceNameRefresh: jest.fn() }));
jest.mock("@/hooks/useNotificationListeners", () => ({ useNotificationListeners: jest.fn() }));
jest.mock("@/hooks/useAlarmDeepLink", () => ({ useAlarmDeepLink: jest.fn() }));
jest.mock("@/utils/coldStart", () => ({ isColdStart: () => true, endColdStart: jest.fn() }));
jest.mock("@/utils/reviewPrompt", () => ({ trackAppSession: jest.fn() }));
jest.mock("@/utils/devMenu", () => ({ registerDevMenu: jest.fn() }));
jest.mock("@/utils/crashHandler", () => ({ installCrashHandler: jest.fn() }));
jest.mock("@/screenshot-mode/router", () => ({ installScreenshotRouter: () => undefined }));
let mockPhase: Phase | undefined;
jest.mock("@/contexts/PhaseContext", () => ({
  ...jest.requireActual("@/contexts/PhaseContext"),
  usePrayerPhaseSource: () => mockPhase,
}));
jest.mock("@/components/ToastHost", () => ({ ToastHost: () => null }));
jest.mock("@/components/CrashReportPrompt", () => () => null);
jest.mock("@/components/WhatsNewSheet", () => () => null);
jest.mock("@gorhom/bottom-sheet", () => ({ BottomSheetModalProvider: passThrough }));
jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);

const mockLaunch = { ready: true, launchedByAlert: false, fromIcon: false };
jest.mock("@/hooks/useLaunchSource", () => ({ useLaunchSource: () => mockLaunch }));
let mockPath: OnboardingPath | null = null;
let mockAlertLaunch = false;
jest.mock("@/hooks/useOnboardingPath", () => ({
  useOnboardingPath: () => ({ path: mockPath, alertLaunch: mockAlertLaunch }),
}));

type ScreenProps = { name: string; options?: { gestureEnabled?: boolean } };

/** What each wired part was last handed. */
const mockSeen: {
  gatePath?: unknown;
  canNavigate?: boolean;
  controlsCanNavigate?: boolean;
  alertLaunch?: boolean;
  fold?: Fold;
  screenLayout?: unknown;
  screenOptions?: unknown;
  screens?: ScreenProps[];
} = {};
jest.mock("@/hooks/useNotificationResponses", () => ({
  useNotificationResponses: (canNavigate: boolean) => {
    mockSeen.canNavigate = canNavigate;
  },
}));
jest.mock("@/hooks/useControlScreens", () => ({
  useControlScreens: (canNavigate: boolean) => {
    mockSeen.controlsCanNavigate = canNavigate;
  },
}));
jest.mock("@/components/onboarding/flow/OnboardingGate", () => ({
  OnboardingGate: ({ path, children }: { path: unknown; children?: ReactNode }) => {
    mockSeen.gatePath = path;
    const { useFold } = jest.requireActual<typeof import("@/hooks/useFold")>("@/hooks/useFold");
    mockSeen.fold = useFold();
    // The app under the gate reads the launch's alert latch.
    const { use } = jest.requireActual("react");
    const { AlertLaunchContext } = jest.requireActual("@/contexts/AlertLaunchContext");
    mockSeen.alertLaunch = use(AlertLaunchContext);
    return children;
  },
}));

const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
// A system column of 84 pt on one side, with a status bar and a home bar.
const AT_RIGHT: EdgeInsets = { top: 59, right: 84, bottom: 34, left: 0 };
const AT_LEFT: EdgeInsets = { top: 59, right: 0, bottom: 34, left: 84 };
const LOCALE_OF = { [AppDirection.LTR]: AppLocale.EN, [AppDirection.RTL]: AppLocale.AR };

/** The root frame's style as a phone in `phone` draws it, in an `app` layout. */
const drawnFrame = (phone: AppDirection, app: AppDirection) =>
  drawnSides(
    onPhone(StyleSheet.flatten(screen.getByTestId(ROOT_FRAME_ID).props.style), phone),
    app
  );

const renderRoot = async () => {
  const view = await render(<RootLayout />);
  await act(async () => undefined);
  return view;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockLaunch.ready = true;
  mockLaunch.launchedByAlert = false;
  mockLaunch.fromIcon = false;
  mockPhase = undefined;
  mockPath = null;
  mockAlertLaunch = false;
  mockSegments = [];
  for (const key of Object.keys(mockSeen)) delete mockSeen[key as keyof typeof mockSeen];
  mockInsets = NONE;
  useAppStore.setState({ hasHydrated: true, locale: AppLocale.EN });
});

describe("RootLayout wiring", () => {
  it("installs the crash handler when the module loads, before any render", () => {
    expect(crashHandlerInstallsAtLoad).toBe(1);
  });

  it("holds the splash until the launch source is read", async () => {
    mockLaunch.ready = false;
    const view = await renderRoot();

    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    expect(mockSeen.gatePath).toBeUndefined();

    mockLaunch.ready = true;
    await view.rerender(<RootLayout />);
    await act(async () => undefined);

    expect(SplashScreen.hideAsync).toHaveBeenCalled();
  });

  it("fades the native splash as soon as the app is ready", async () => {
    await renderRoot();

    expect(SplashScreen.setOptions).toHaveBeenLastCalledWith(SPLASH_EXIT.FADE);
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(SPLASH_PART.COVER, { includeHiddenElements: true })).toBeNull();
  });

  it("covers the ready app, outside its frame, on a start from the icon", async () => {
    mockLaunch.fromIcon = true;
    mockPhase = PHASE.DAY;
    useAppStore.setState({ isFirstRun: false, upgradePath: UPGRADE_PATH_STATE.DONE });
    await renderRoot();

    expect(screen.getByTestId(SPLASH_PART.COVER, { includeHiddenElements: true })).toBeTruthy();
    const frame = within(screen.getByTestId(ROOT_FRAME_ID));
    expect(frame.queryByTestId(SPLASH_PART.COVER, { includeHiddenElements: true })).toBeNull();
    expect(mockSeen.screens).not.toHaveLength(0);
  });

  it("opens taps while the upgrade path shows", async () => {
    mockPath = ONBOARDING_PATH.UPGRADE;
    await renderRoot();

    expect(mockSeen.gatePath).toBe(ONBOARDING_PATH.UPGRADE);
    expect(mockSeen.canNavigate).toBe(true);
    expect(mockSeen.controlsCanNavigate).toBe(true);
  });

  it("holds taps during the first run", async () => {
    mockPath = ONBOARDING_PATH.FIRST_RUN;
    await renderRoot();

    expect(mockSeen.gatePath).toBe(ONBOARDING_PATH.FIRST_RUN);
    expect(mockSeen.canNavigate).toBe(false);
    expect(mockSeen.controlsCanNavigate).toBe(false);
  });

  it.each([true, false])("hands the app the launch's alert latch (%s)", async (latched) => {
    mockAlertLaunch = latched;
    await renderRoot();

    expect(mockSeen.alertLaunch).toBe(latched);
  });

  it("shows the app with no path", async () => {
    await renderRoot();

    expect(mockSeen.gatePath).toBeNull();
    expect(mockSeen.canNavigate).toBe(true);
    expect(mockSeen.controlsCanNavigate).toBe(true);
  });
});

describe("RootLayout fold", () => {
  const DIVISION = division({ x: 228, y: 0, width: 20, height: 841 });
  const NO_FOLD: Fold = { state: FOLD_STATE.NONE };
  const foldAt = (start: number): Fold => ({
    state: FOLD_STATE.FLAT,
    band: { axis: FOLD_AXIS.VERTICAL, start, size: 20 },
  });

  type Drawn = { type: string; props: { testID?: string }; children: Drawn[] | null };

  /** What is drawn, without the handlers, which differ on every render. */
  const drawnTree = async () => {
    const view = await renderRoot();
    const tree: Drawn = JSON.parse(JSON.stringify(view.toJSON()));
    await view.unmount();
    return tree;
  };

  const holdsFrame = ({ children }: Drawn) =>
    children?.some(({ props }) => props.testID === ROOT_FRAME_ID) ?? false;

  /** The tree with the view around the app's frame taken out, and that view. */
  const unwrapFrame = (node: Drawn): { tree: Drawn; wrapper: Drawn | undefined } => {
    const [child] = node.children ?? [];
    if (!child) return { tree: node, wrapper: undefined };
    if (holdsFrame(child)) return { tree: { ...node, children: child.children }, wrapper: child };
    const { tree, wrapper } = unwrapFrame(child);
    return { tree: { ...node, children: [tree] }, wrapper };
  };

  beforeEach(() => {
    resetRegions();
    regionsMock.box = { width: 674, height: 841 };
  });
  afterEach(resetRegions);

  it.each([
    ["a device with no fold", [CAMERA], NO_FOLD],
    ["a fold", [CAMERA, DIVISION], foldAt(228)],
  ])("tells the screens of %s", async (_name, regions, fold) => {
    await reportRegions(regions);
    await renderRoot();

    expect(screen.getByTestId(ROOT_FRAME_ID)).toBeOnTheScreen();
    expect(mockSeen.fold).toEqual(fold);
  });

  it.each([
    ["LTR", AppLocale.EN, 148],
    ["RTL", AppLocale.AR, 426],
  ])("measures a screen's fold from the frame's padded edge in %s", async (...row) => {
    const [, locale, fromFrame] = row;
    useAppStore.setState({ locale });
    mockInsets = { ...NONE, left: 80 };
    await reportRegions([DIVISION]);
    await renderRoot();

    expect(mockSeen.fold).toEqual(foldAt(fromFrame));
  });

  it.each([
    ["nothing is reported", []],
    ["there is a fold", [DIVISION]],
  ])("adds one bare view that fills the window when %s", async (_name, regions) => {
    mockInsets = AT_RIGHT;
    regionsMock.view = false;
    const without = await drawnTree();
    regionsMock.view = true;
    await reportRegions(regions);
    const { tree, wrapper } = unwrapFrame(await drawnTree());

    expect(tree).toEqual(without);
    expect(wrapper?.props).toEqual({ style: { flex: 1 } });
  });
});

describe("RootLayout screens", () => {
  it("turns the edge swipe off on Focus, where a swipe counts and moves", async () => {
    await renderRoot();

    const focus = mockSeen.screens?.find(
      ({ name }) => name === BACK_DESTINATION.ATHKAR_FOCUS.route
    );
    expect(focus?.options?.gestureEnabled).toBe(false);
  });

  it("turns the edge swipe off on the tabs, where a swipe turns the Mushaf's page", async () => {
    await renderRoot();

    const tabs = mockSeen.screens?.find(({ name }) => name === TAB_GROUP);
    expect(tabs?.options?.gestureEnabled).toBe(false);
  });

  it("slides every page in on a wide window, a list's page too", async () => {
    await setWindow(WINDOWS.duoInner);
    await renderRoot();

    // A swap beside the list changes the page's params; only a push slides.
    expect(mockSeen.screenOptions).toEqual({ headerShown: false });
    await setWindow(PHONE);
  });

  it("names only screens that exist as routes", async () => {
    await renderRoot();

    const names = mockSeen.screens?.map(({ name }) => name) ?? [];
    expect(names).not.toHaveLength(0);
    for (const name of names) {
      const route = join(__dirname, "..", name);
      expect([route, `${route}.tsx`].some((path) => existsSync(path))).toBe(true);
    }
  });
});

// Each screen pads its own top, so the frame never flips mid-transition.
describe("RootLayout frame", () => {
  it("hands the stack each screen's top edge", async () => {
    await renderRoot();

    expect(mockSeen.screenLayout).toBe(rootScreenLayout);
  });

  it.each([
    ["a sky screen", BACK_DESTINATION.SETTINGS_ABOUT.route],
    ["a padded screen", BACK_DESTINATION.SETTINGS_ACKNOWLEDGEMENTS.route],
  ])("pads the sides and leaves the top and bottom to %s", async (_name, route) => {
    mockSegments = route.split("/");
    mockInsets = AT_RIGHT;
    await renderRoot();

    expect(drawnFrame(AppDirection.LTR, AppDirection.LTR)).toMatchObject({
      paddingLeft: 0,
      paddingRight: AT_RIGHT.right,
    });
    expect(drawnFrame(AppDirection.LTR, AppDirection.LTR)).not.toHaveProperty("paddingTop");
    expect(drawnFrame(AppDirection.LTR, AppDirection.LTR)).not.toHaveProperty("paddingBottom");
  });

  it("stays one native view, so a sheet never moves the app to another parent", async () => {
    await renderRoot();

    expect(screen.getByTestId(ROOT_FRAME_ID).props.collapsable).toBe(false);
  });

  describe.each(PHONE_APP_PAIRS)("on a $phone phone with the app in $app", ({ phone, app }) => {
    it.each([
      ["right", AT_RIGHT],
      ["left", AT_LEFT],
    ])("keeps the inset on the %s", async (_side, insets) => {
      mockInsets = insets;
      useAppStore.setState({ locale: LOCALE_OF[app] });
      await renderRoot();

      expect(drawnFrame(phone, app)).toMatchObject({
        paddingLeft: insets.left,
        paddingRight: insets.right,
      });
    });

    it("pads nothing with no side insets", async () => {
      useAppStore.setState({ locale: LOCALE_OF[app] });
      await renderRoot();

      expect(drawnFrame(phone, app)).toMatchObject({ paddingLeft: 0, paddingRight: 0 });
    });
  });
});

import React from "react";
import { AccessibilityInfo } from "react-native";
import { act, render, screen, userEvent, within } from "@testing-library/react-native";

import { PANE_PART } from "@/components/ui/pane-pair";
import { PANES, PANE_WIDTH } from "@/constants/Panes";
import { QIBLA_LARGE_PART } from "@/constants/QiblaLarge";
import { STATE_PANEL_KIND } from "@/constants/StatePanel";
import {
  CompassLocationPermissionAccuracy,
  CompassLocationSource,
  CompassNorthReference,
  CompassOverlayVariant,
  CompassReliabilityIssue,
  QiblaGuidanceKind,
  QiblaTurnSide,
} from "@/enums/compass";
import { LocalPermissionStatus } from "@/enums/location";
import type { CompassData } from "@/hooks/useCompass";
import type { CompassLocationResult } from "@/hooks/useCompassLocation";
import { useQiblaHaptics } from "@/hooks/useQiblaHaptics";
import { EXPANDED_MIN_DP } from "@/hooks/useDeviceClass";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import type { CompassLocationFix } from "@/types/compass";
import { calculateQiblaDirection } from "@/utils/compass";
import { QIBLA_DIAL_MAX_SIZE } from "@/utils/qiblaDialGeometry";

import CompassScreen from "@/app/(tabs)/compass";

type Props = Record<string, unknown>;
const DIAL_ID = "qibla-dial";
const DETAILS_TITLE = "compass.details.title";
const BEARING_ROW = /^compass\.details\.qibla: /;
const HEADING_LABEL = "compass.details.heading";
const SHEET_ID = "details-sheet";
const GUTTER = 20;
const turned = ({ width, height }: { width: number; height: number }) => ({
  width: height,
  height: width,
});
// The narrowest window that holds two panes: the start pane at its minimum.
const TWO_PANES_MIN = { width: 2 * PANE_WIDTH.MIN + PANE_WIDTH.GAP, height: EXPANDED_MIN_DP };
const WINDOW_CASES = [
  { window: WINDOWS.phone, panes: PANES.ONE, dialSize: QIBLA_DIAL_MAX_SIZE.COMPACT },
  { window: WINDOWS.ipad11Half, panes: PANES.ONE, dialSize: QIBLA_DIAL_MAX_SIZE.EXPANDED },
  // Too short for the expanded class: the compact cap.
  { window: WINDOWS.freeForm, panes: PANES.TWO, dialSize: QIBLA_DIAL_MAX_SIZE.COMPACT },
  // The dial fills its pane less the gutters.
  { window: TWO_PANES_MIN, panes: PANES.TWO, dialSize: PANE_WIDTH.MIN - 2 * GUTTER },
];

// Windows with room for the large layout, and the way it runs.
const LARGE_CASES = [
  { window: WINDOWS.duoInner, direction: "column" },
  { window: turned(WINDOWS.duoInner), direction: "row" },
  { window: WINDOWS.ipad11, direction: "column" },
  { window: turned(WINDOWS.ipad11), direction: "row" },
  { window: WINDOWS.ipad13Half, direction: "column" },
];

const mockCompassDial = jest.fn<React.ReactElement, [Props]>(() => {
  const { View } = jest.requireActual("react-native");
  return <View testID={DIAL_ID} />;
});
const mockDialMounted = jest.fn<void, []>();
const mockCompassOverlay = jest.fn<null, [Props]>(() => null);
const mockCompassDetailsSheet = jest.fn<void, [Props]>();
const mockScreenHeader = jest.fn<null, [Props]>(() => null);
const mockSpokenStatus = jest.fn<null, [Props]>(() => null);
const mockStatePanel = jest.fn<null, [Props]>(() => null);
const mockUseCompass = jest.fn<CompassData, [unknown]>();
const mockUseCompassLocation = jest.fn<CompassLocationResult, [unknown]>();
const mockIsFocused = jest.fn(() => true);

jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useIsFocused: () => mockIsFocused(),
}));

jest.mock("lucide-react-native", () => ({ Info: "Info", RefreshCw: "RefreshCw" }));

// Keys come back as they are; options, when given, follow as JSON.
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      if (key === "a11y.sentences") return `${options?.first}. ${options?.second}`;
      return options ? `${key} ${JSON.stringify(options)}` : key;
    },
    i18n: { language: "en" },
  }),
  // The screen reaches the i18n bootstrap through the font context.
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

jest.mock("@/components/ui/screen-header", () => ({
  ScreenHeader: (props: Props) => mockScreenHeader(props),
}));
jest.mock("@/components/compass/CompassDial", () => ({
  CompassDial: (props: Props) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(() => mockDialMounted(), []);
    return mockCompassDial(props);
  },
}));
jest.mock("@/components/compass/CompassOverlay", () => ({
  CompassOverlay: (props: Props) => mockCompassOverlay(props),
}));
jest.mock("@/components/compass/CompassDetailsSheet", () => ({
  ...jest.requireActual("@/components/compass/CompassDetailsSheet"),
  CompassDetailsSheet: (
    props: React.ComponentProps<
      typeof import("@/components/compass/CompassDetailsSheet").CompassDetailsSheet
    >
  ) => {
    const { CompassDetailsSheet } = jest.requireActual("@/components/compass/CompassDetailsSheet");
    mockCompassDetailsSheet(props);
    return <CompassDetailsSheet {...props} />;
  },
}));
jest.mock("@/components/ui/actionsheet", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Actionsheet: ({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) =>
      isOpen ? <View testID="details-sheet">{children}</View> : null,
    ActionsheetContent: ({ children }: { children: React.ReactNode }) => children,
  };
});
jest.mock("@/components/ui/button", () => ({ Button: () => null }));
jest.mock("@/components/ui/hstack", () => {
  const { View } = jest.requireActual("react-native");
  return { HStack: View };
});
jest.mock("@/components/ui/card", () => ({ Card: jest.requireActual("react-native").View }));
jest.mock("@/hooks/useTextScale", () => ({ useTextScale: () => 1 }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/components/ui/screen-content", () => ({
  ScreenContent: ({ children }: { children?: React.ReactNode }) => children ?? null,
  screenGutterWidth: () => 20,
}));
jest.mock("@/components/ui/sky-background", () => {
  const { ScrollView, View } = jest.requireActual("react-native");
  return {
    ScreenSky: ({ children }: { children?: React.ReactNode }) => children ?? null,
    SkyOccluder: ({ children, style }: { children?: React.ReactNode; style?: object }) => (
      <View testID="occluder" style={style}>
        {children}
      </View>
    ),
    SkyScrollView: ScrollView,
  };
});
jest.mock("@/components/ui/box", () => ({
  Box: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));
jest.mock("@/components/ui/vstack", () => ({
  // A tagged stack keeps its props, so a test can read the way it runs.
  VStack: ({ children, ...props }: { children?: React.ReactNode; testID?: string }) => {
    const { View } = jest.requireActual("react-native");
    return props.testID ? <View {...props}>{children}</View> : (children ?? null);
  },
}));
jest.mock("@/components/ui/text", () => {
  const { Text } = jest.requireActual("react-native");
  return { Text };
});
jest.mock("@/components/ui/list-group", () => ({
  ListGroup: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));
jest.mock("@/components/ui/list-row", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    ListRow: ({ title, status }: { title: string; status?: string }) => (
      <Text>{`${title}: ${status}`}</Text>
    ),
  };
});
jest.mock("@/components/ui/pill", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    PILL_TONE: { ACCENT: "accent", WARN: "warn", NEUTRAL: "neutral" },
    Pill: ({ children, tone }: { children: string; tone: string }) => (
      <Text testID={`pill-${tone}`}>{children}</Text>
    ),
  };
});
jest.mock("@/components/ui/state-panel", () => ({
  StatePanel: (props: Props) => mockStatePanel(props),
}));
jest.mock("@/components/ui/callout", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    CALLOUT_TONE: { WARN: "warn", INFO: "info", PLACE: "place", DANGER: "danger" },
    Callout: ({
      body,
      action,
    }: {
      body: string;
      action?: { label: string; onPress: () => void };
    }) => (
      <>
        <Text>{body}</Text>
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={action.onPress}
          />
        ) : null}
      </>
    ),
  };
});
jest.mock("@/components/ui/text-action", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    TextAction: ({ label, onPress }: { label: string; onPress: () => void }) => (
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} />
    ),
  };
});
jest.mock("@/components/ui/live-region", () => ({
  SpokenStatus: (props: Props) => mockSpokenStatus(props),
}));

jest.mock("@/hooks/useAppVisibility", () => ({
  useAppVisibility: () => ({ isActive: true }),
}));
jest.mock("@/hooks/useCompass", () => ({
  useCompass: (options: unknown) => mockUseCompass(options),
}));
jest.mock("@/hooks/useCompassLocation", () => ({
  useCompassLocation: (options: unknown) => mockUseCompassLocation(options),
}));
jest.mock("@/hooks/useDelayedFlag", () => ({
  useDelayedFlag: (value: boolean) => value,
}));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/hooks/useQiblaHaptics", () => ({ useQiblaHaptics: jest.fn() }));
jest.mock("@/screenshot-mode/useScreenshotSeed", () => ({
  useScreenshotSeed: () => null,
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));
jest.mock("@/stores/location", () => {
  // One state object, so a shallow selector sees the same values each render.
  const state = {
    locationMode: "device",
    manualLocation: null,
    manualLocationChosenAt: null,
    localizedLocation: { city: "", country: "" },
    localizedLocale: null,
    locationDetails: { address: null },
  };
  return {
    useLocationStore: (selector: (current: unknown) => unknown) => selector(state),
  };
});

jest.mock("@/utils/number", () => ({
  formatNumberToLocale: (value: string) => value,
}));

const NOW = 1_750_000_000_000;

const savedFix: CompassLocationFix = {
  latitude: 24.7136,
  longitude: 46.6753,
  accuracyMeters: 12,
  altitude: 610,
  timestamp: NOW - 60_000,
};

const reliableCompass: CompassData = {
  heading: 220,
  accuracyDegrees: 8,
  northReference: CompassNorthReference.TRUE,
  isAvailable: true,
  isActive: true,
  isValid: true,
  timestamp: NOW - 100,
  observedAt: NOW,
  source: "rotation_vector",
  error: null,
  tiltDegrees: null,
};

const locationResult = (overrides: Partial<CompassLocationResult> = {}): CompassLocationResult => ({
  fix: savedFix,
  source: CompassLocationSource.SAVED,
  issue: null,
  permissionStatus: LocalPermissionStatus.GRANTED,
  permissionAccuracy: CompassLocationPermissionAccuracy.PRECISE,
  canAskAgain: true,
  needsSettings: false,
  isRefreshing: false,
  refresh: jest.fn(async () => undefined),
  openSettings: jest.fn(async () => undefined),
  ...overrides,
});

const renderScreen = () => render(<CompassScreen />);

const rotateToReading = async (reading: CompassData) => {
  mockUseCompass.mockReturnValue(reading);
  await screen.rerender(<CompassScreen />);
};
const rotateTo = (heading: number) => rotateToReading({ ...reliableCompass, heading });

const QIBLA = calculateQiblaDirection(24.7136, 46.6753);
const lastProps = <Result,>(mock: jest.Mock<Result, [Props]>) => mock.mock.calls.at(-1)?.[0];
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const mockUseQiblaHaptics = jest.mocked(useQiblaHaptics);
const lastHaptics = () => mockUseQiblaHaptics.mock.calls.at(-1)?.[0];
const noLocation = () =>
  locationResult({
    fix: null,
    source: CompassLocationSource.NONE,
    issue: CompassReliabilityIssue.LOCATION_REQUIRED,
  });
const hasText = (pattern: RegExp) => screen.queryAllByText(pattern).length > 0;

describe("CompassScreen", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    jest.clearAllMocks();
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
    jest
      .spyOn(AccessibilityInfo, "addEventListener")
      .mockReturnValue({ remove: jest.fn() } as never);
    mockUseCompass.mockReturnValue(reliableCompass);
    mockUseCompassLocation.mockReturnValue(locationResult());
    mockIsFocused.mockReturnValue(true);
  });

  afterEach(async () => {
    await setWindow(PHONE);
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("titles the screen Qibla and opens the details from the header", async () => {
    await renderScreen();
    const header = lastProps(mockScreenHeader);
    expect(header?.title).toBe("tools.compass.title");

    const [info] = header?.actions as { label: string; onPress: () => void }[];
    expect(info.label).toBe(DETAILS_TITLE);
    await act(() => info.onPress());
    expect(lastProps(mockCompassDetailsSheet)?.open).toBe(true);
  });

  it.each(WINDOW_CASES)(
    "lays out the dial and details at $window.width × $window.height",
    async ({ window, panes, dialSize }) => {
      await setWindow(window);
      await renderScreen();

      const start = within(screen.getByTestId(PANE_PART.START));
      expect(start.getByTestId(DIAL_ID)).toBeOnTheScreen();
      expect(mockCompassDial.mock.lastCall?.[0]).toEqual(
        expect.objectContaining({ size: dialSize, heading: reliableCompass.heading })
      );
      // The bearing stays under the dial at every width.
      expect(start.getByText(BEARING_ROW)).toBeOnTheScreen();

      if (panes === PANES.ONE) {
        expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
        expect(lastProps(mockCompassDetailsSheet)?.open).toBe(false);
      } else {
        const end = within(screen.getByTestId(PANE_PART.END));
        expect(end.getByText(DETAILS_TITLE)).toBeOnTheScreen();
        expect(end.getByText(HEADING_LABEL)).toBeOnTheScreen();
        expect(end.queryByText(BEARING_ROW)).toBeNull();
        expect(lastProps(mockScreenHeader)?.actions).toBeUndefined();
      }
    }
  );

  it.each(LARGE_CASES)(
    "fills one page with a large dial at $window.width × $window.height",
    async ({ window, direction }) => {
      await setWindow(window);
      await renderScreen();

      expect(Number(lastProps(mockCompassDial)?.size)).toBeGreaterThan(
        QIBLA_DIAL_MAX_SIZE.EXPANDED
      );
      expect(screen.getByTestId(QIBLA_LARGE_PART.ROOT)).toHaveProp("flexDirection", direction);
      expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
      // The details stay behind the header's button.
      expect(lastProps(mockScreenHeader)?.actions).toHaveLength(1);
      expect(screen.getByText("compass.details.qibla")).toBeOnTheScreen();
      expect(screen.getByText("compass.details.distance")).toBeOnTheScreen();
    }
  );

  it("keeps the dial mounted when a large window turns", async () => {
    await setWindow(WINDOWS.ipad11);
    await renderScreen();
    await setWindow(turned(WINDOWS.ipad11));
    expect(mockDialMounted).toHaveBeenCalledTimes(1);
  });

  it("stacks the message over the bearing on a large window without a compass", async () => {
    await setWindow(turned(WINDOWS.ipad11));
    mockUseCompass.mockReturnValue({
      ...reliableCompass,
      isAvailable: false,
      error: CompassReliabilityIssue.SENSOR_UNAVAILABLE,
    });
    await renderScreen();
    expect(screen.getByTestId(QIBLA_LARGE_PART.ROOT)).toHaveProp("flexDirection", "column");
    expect(screen.getByText("compass.details.qibla")).toBeOnTheScreen();
  });

  it.each([
    { window: PHONE, alignSelf: "center" as const },
    { window: WINDOWS.ipad11, alignSelf: "center" as const },
    { window: turned(WINDOWS.ipad11), alignSelf: "flex-start" as const },
  ])(
    "keeps the words' box to the words at $window.width × $window.height",
    async ({ window, alignSelf }) => {
      await setWindow(window);
      await renderScreen();
      const box = screen
        .getAllByTestId("occluder")
        .find((each) => within(each).queryByText("compass.hint.turnRight"));
      expect(box).toHaveStyle({ alignSelf });
    }
  );

  it.each([
    { window: PHONE, lines: undefined },
    { window: WINDOWS.ipad11, lines: 1 },
    { window: turned(WINDOWS.ipad11), lines: undefined },
  ])(
    "holds the headline over a centred page to one line: $window.width × $window.height",
    async ({ window, lines }) => {
      await setWindow(window);
      await renderScreen();
      expect(screen.getByText("compass.hint.turnRight").props.numberOfLines).toBe(lines);
    }
  );

  it.each([
    { window: PHONE, large: false },
    { window: WINDOWS.ipad11, large: true },
  ])("sizes a hint over the dial for $window.width × $window.height", async ({ window, large }) => {
    await setWindow(window);
    mockUseCompass.mockReturnValue({ ...reliableCompass, accuracyDegrees: 60 });
    await renderScreen();
    expect(Boolean(lastProps(mockCompassOverlay)?.large)).toBe(large);
  });

  // The pane and the sheet show one body, gated in one place.
  it.each([
    { window: WINDOWS.ipad11Half, details: () => screen.getByTestId(SHEET_ID) },
    { window: WINDOWS.freeForm, details: () => screen.getByTestId(PANE_PART.END) },
  ])(
    "hides the sensor rows without a compass at $window.width × $window.height",
    async ({ window, details }) => {
      await setWindow(window);
      mockUseCompass.mockReturnValue({
        ...reliableCompass,
        isAvailable: false,
        error: CompassReliabilityIssue.SENSOR_UNAVAILABLE,
      });
      await renderScreen();
      const info = (
        lastProps(mockScreenHeader)?.actions as { onPress: () => void }[] | undefined
      )?.at(0);
      if (info) await act(() => info.onPress());

      const body = within(details());
      expect(body.getByText(DETAILS_TITLE)).toBeOnTheScreen();
      expect(body.queryByText(HEADING_LABEL)).toBeNull();
      expect(body.queryByText("compass.details.northReference")).toBeNull();
      expect(screen.queryByTestId(DIAL_ID)).toBeNull();
      expect(screen.getByText(BEARING_ROW)).toBeOnTheScreen();
    }
  );

  // The pane stands in for the sheet; a fold back must not pop the sheet up untapped.
  it("closes the sheet when the details move into a pane", async () => {
    await setWindow(WINDOWS.ipad11Half);
    await renderScreen();
    const [info] = lastProps(mockScreenHeader)?.actions as { onPress: () => void }[];
    await act(() => info.onPress());
    expect(screen.getByTestId(SHEET_ID)).toBeOnTheScreen();

    await setWindow(WINDOWS.freeForm);
    await setWindow(WINDOWS.ipad11Half);

    expect(screen.queryByTestId(SHEET_ID)).toBeNull();
  });

  it("gives the dial the Qibla, the turn and a wedge sized by the real error", async () => {
    await renderScreen();
    const dial = lastProps(mockCompassDial);

    expect(dial?.qiblaDirection).toBeCloseTo(QIBLA, 5);
    expect(dial?.guidance).toEqual({
      kind: QiblaGuidanceKind.TURN,
      side: QiblaTurnSide.RIGHT,
      degrees: Math.round(QIBLA - reliableCompass.heading),
    });
    // 8° heading error plus a sub-degree bearing error rounds up to 9.
    expect(dial?.wedgeHalfWidth).toBe(9);
    expect(screen.getByText("compass.hint.turnRight")).toBeOnTheScreen();
    expect(screen.getByTestId("pill-neutral")).toHaveTextContent(/compass\.trust\.good.*"9"/);
  });

  it("reads the dial as the turn and the trust, in 10° steps", async () => {
    await renderScreen();
    const label = String(lastProps(mockCompassDial)?.accessibilityLabel);
    expect(label).toMatch(/a11y\.compass\.turnRight \{"count":20\}/);
    expect(label).toMatch(/a11y\.compass\.trustGood \{"count":9\}/);
    expect(String(lastProps(mockSpokenStatus)?.message)).toMatch(
      /a11y\.compass\.turnRight \{"count":20\}/
    );
  });

  it("says the person faces the Qibla when the reading allows it", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, heading: QIBLA });
    await renderScreen();
    expect(lastProps(mockCompassDial)?.guidance).toEqual({ kind: QiblaGuidanceKind.ALIGNED });
    expect(screen.getByText("compass.guide.aligned")).toBeOnTheScreen();
  });

  it("shows arrival but claims nothing when the platform gives no accuracy", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, accuracyDegrees: null, heading: 200 });
    await renderScreen();
    await rotateToReading({ ...reliableCompass, accuracyDegrees: null, heading: QIBLA });

    expect(lastProps(mockCompassDial)?.guidance).toEqual({ kind: QiblaGuidanceKind.CLOSE });
    expect(lastProps(mockCompassDial)?.wedgeHalfWidth).toBeNull();
    expect(screen.getByText("compass.guide.close")).toBeOnTheScreen();
    expect(screen.getByTestId("pill-neutral")).toHaveTextContent("compass.trust.unknown");
    expect(lastHaptics()?.graded).toBe(false);
  });

  it("holds the aligned band until the heading clears its outer edge", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, heading: QIBLA });
    await renderScreen();
    await rotateTo(QIBLA + 7);
    expect(lastProps(mockCompassDial)?.guidance).toEqual({ kind: QiblaGuidanceKind.ALIGNED });
    await rotateTo(QIBLA + 9);
    expect(lastProps(mockCompassDial)?.guidance).toEqual(
      expect.objectContaining({ kind: QiblaGuidanceKind.TURN })
    );
  });

  it("lists the Qibla direction and the distance as facts", async () => {
    await renderScreen();
    expect(hasText(/^compass\.details\.qibla: /)).toBe(true);
    expect(hasText(/^compass\.details\.distance: /)).toBe(true);
    expect(hasText(/compass\.locationSavedAge\.minutes/)).toBe(true);
  });

  it("falls back to a plain compass and offers location when no fix exists", async () => {
    const refresh = jest.fn(async () => undefined);
    mockUseCompassLocation.mockReturnValue({ ...noLocation(), refresh });
    mockUseCompass.mockReturnValue({
      ...reliableCompass,
      northReference: CompassNorthReference.MAGNETIC,
    });

    await renderScreen();
    const dial = lastProps(mockCompassDial);
    expect(dial?.qiblaDirection).toBeNull();
    expect(dial?.guidance).toBeNull();
    expect(screen.getByText("compass.locationOff.body")).toBeOnTheScreen();
    expect(screen.queryByTestId("pill-neutral")).not.toBeOnTheScreen();

    await user().press(screen.getByRole("button", { name: "compass.action.allowLocation" }));
    expect(refresh).toHaveBeenCalled();
  });

  it("sends the person to Settings once the system will not ask again", async () => {
    const openSettings = jest.fn(async () => undefined);
    mockUseCompassLocation.mockReturnValue({ ...noLocation(), needsSettings: true, openSettings });
    await renderScreen();

    await user().press(screen.getByRole("button", { name: "compass.action.openSettings" }));
    expect(openSettings).toHaveBeenCalled();
  });

  it("dims the dial under the calibrate overlay and says calibration is needed", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, accuracyDegrees: 60 });
    await renderScreen();

    expect(lastProps(mockCompassOverlay)?.variant).toBe(CompassOverlayVariant.CALIBRATE);
    expect(lastProps(mockCompassDial)?.dimmed).toBe(true);
    expect(screen.getByTestId("pill-warn")).toHaveTextContent(
      "compass.sensorReliability.needsCalibration"
    );
  });

  it("asks to hold the phone flat when tilted", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, tiltDegrees: 40 });
    await renderScreen();
    expect(lastProps(mockCompassOverlay)?.variant).toBe(CompassOverlayVariant.HOLD_FLAT);
  });

  it("grades the haptics toward the Qibla only when the reading is trusted", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, heading: 200 });
    await renderScreen();
    expect(lastHaptics()).toEqual({ heading: 200, target: QIBLA, graded: true, active: true });
  });

  it("silences the haptics while an overlay asks for calibration or a flat phone", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, tiltDegrees: 40 });
    await renderScreen();
    expect(lastHaptics()?.active).toBe(false);
  });

  it("silences the haptics while the tab is out of focus", async () => {
    mockIsFocused.mockReturnValue(false);
    mockUseCompass.mockReturnValue({ ...reliableCompass, heading: 200 });
    await renderScreen();
    expect(lastHaptics()?.active).toBe(false);
  });

  it("announces nothing while the tab is out of focus", async () => {
    mockIsFocused.mockReturnValue(false);
    mockUseCompass.mockReturnValue({ ...reliableCompass, heading: 200 });
    await renderScreen();
    expect(lastProps(mockSpokenStatus)?.message).toBeNull();
  });

  it("shows a loading panel while the sensor starts", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, isActive: false });
    await renderScreen();

    expect(mockCompassDial).not.toHaveBeenCalled();
    expect(lastProps(mockStatePanel)).toEqual(
      expect.objectContaining({
        kind: STATE_PANEL_KIND.LOADING,
        title: "compass.issue.sensor_starting.title",
      })
    );
  });

  it("keeps the bearing useful when the device has no compass", async () => {
    mockUseCompass.mockReturnValue({
      ...reliableCompass,
      isAvailable: false,
      error: CompassReliabilityIssue.SENSOR_UNAVAILABLE,
    });
    await renderScreen();

    expect(mockCompassDial).not.toHaveBeenCalled();
    expect(lastProps(mockStatePanel)).toEqual(
      expect.objectContaining({
        kind: STATE_PANEL_KIND.UNAVAILABLE,
        title: "compass.issue.sensor_unavailable.title",
        body: "compass.noSensor.body",
      })
    );
    expect(hasText(/^compass\.details\.qibla: /)).toBe(true);
  });

  it("offers compass-only when true north is unavailable, and honours it", async () => {
    mockUseCompass.mockReturnValue({
      ...reliableCompass,
      northReference: CompassNorthReference.MAGNETIC,
    });
    await renderScreen();

    expect(mockCompassDial).not.toHaveBeenCalled();
    expect(lastProps(mockStatePanel)?.title).toBe("compass.issue.true_north_unavailable.title");

    await user().press(screen.getByRole("button", { name: "compass.action.compassOnly" }));

    expect(mockCompassDial).toHaveBeenCalled();
    expect(lastProps(mockCompassDial)?.qiblaDirection).toBeNull();
  });

  it("restarts the sensor from a failed reading", async () => {
    mockUseCompass.mockReturnValue({ ...reliableCompass, isValid: false });
    await renderScreen();
    const panel = lastProps(mockStatePanel);
    const restartKey = (mockUseCompass.mock.calls.at(-1)?.[0] as { restartKey: number }).restartKey;

    await act(() => (panel?.action as { onPress: () => void }).onPress());
    const nextKey = (mockUseCompass.mock.calls.at(-1)?.[0] as { restartKey: number }).restartKey;
    expect(nextKey).toBe(restartKey + 1);
  });
});

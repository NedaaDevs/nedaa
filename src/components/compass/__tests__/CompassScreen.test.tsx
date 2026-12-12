import React from "react";
import { AccessibilityInfo } from "react-native";
import { act, render, screen, userEvent } from "@testing-library/react-native";

import { STATE_PANEL_KIND } from "@/constants/StatePanel";
import {
  CompassLocationPermissionAccuracy,
  CompassLocationSource,
  CompassNorthReference,
  CompassOverlayVariant,
  QiblaGuidanceKind,
  QiblaTurnSide,
} from "@/enums/compass";
import { LocalPermissionStatus } from "@/enums/location";
import type { CompassData } from "@/hooks/useCompass";
import type { CompassLocationResult } from "@/hooks/useCompassLocation";
import { useQiblaHaptics } from "@/hooks/useQiblaHaptics";
import type { CompassLocationFix } from "@/types/compass";
import { calculateQiblaDirection } from "@/utils/compass";

import CompassScreen from "@/app/(tabs)/compass";

type Props = Record<string, unknown>;
const mockCompassDial = jest.fn<null, [Props]>(() => null);
const mockCompassOverlay = jest.fn<null, [Props]>(() => null);
const mockCompassDetailsSheet = jest.fn<null, [Props]>(() => null);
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

jest.mock("lucide-react-native", () => ({ Info: "Info" }));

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

// The font context reads the locale from the app store, which persists to SQLite.

jest.mock("@/components/ui/screen-header", () => ({
  ScreenHeader: (props: Props) => mockScreenHeader(props),
}));
jest.mock("@/components/compass/CompassDial", () => ({
  CompassDial: (props: Props) => mockCompassDial(props),
}));
jest.mock("@/components/compass/CompassOverlay", () => ({
  CompassOverlay: (props: Props) => mockCompassOverlay(props),
}));
jest.mock("@/components/compass/CompassDetailsSheet", () => ({
  CompassDetailsSheet: (props: Props) => mockCompassDetailsSheet(props),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/components/ui/screen-content", () => ({
  ScreenContent: ({ children }: { children?: React.ReactNode }) => children ?? null,
  screenGutterWidth: () => 20,
}));
jest.mock("@/components/ui/sky-background", () => {
  const { ScrollView } = jest.requireActual("react-native");
  const passthrough = ({ children }: { children?: React.ReactNode }) => children ?? null;
  return { ScreenSky: passthrough, SkyOccluder: passthrough, SkyScrollView: ScrollView };
});
jest.mock("@/components/ui/box", () => ({
  Box: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));
jest.mock("@/components/ui/vstack", () => ({
  VStack: ({ children }: { children?: React.ReactNode }) => children ?? null,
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
const lastProps = (mock: jest.Mock<null, [Props]>) => mock.mock.calls.at(-1)?.[0];
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const mockUseQiblaHaptics = jest.mocked(useQiblaHaptics);
const lastHaptics = () => mockUseQiblaHaptics.mock.calls.at(-1)?.[0];
const noLocation = () =>
  locationResult({ fix: null, source: CompassLocationSource.NONE, issue: "location_required" });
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

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("titles the screen Qibla and opens the details from the header", async () => {
    await renderScreen();
    const header = lastProps(mockScreenHeader);
    expect(header?.title).toBe("tools.compass.title");

    const [info] = header?.actions as { label: string; onPress: () => void }[];
    expect(info.label).toBe("compass.details.title");
    await act(() => info.onPress());
    expect(lastProps(mockCompassDetailsSheet)?.open).toBe(true);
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
      error: "sensor_unavailable",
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

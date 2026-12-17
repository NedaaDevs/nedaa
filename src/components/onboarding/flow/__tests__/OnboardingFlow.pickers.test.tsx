// The real flow and steps: a step's sub-view owns the frame's back and primary.
import { BackHandler } from "react-native";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";

import { OnboardingFlow } from "@/components/onboarding/flow/OnboardingFlow";
import {
  ONBOARDING_PART,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { never } from "@/test-helpers/promises";
import { renderWithTheme } from "@/test-helpers/theme";
import type { ManualLocation } from "@/types/location";
import { checkLocationPermission } from "@/utils/location";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("expo-widget", () => ({ reloadPrayerWidgets: jest.fn() }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/databases", () => ({ initDatabases: () => Promise.resolve() }));
jest.mock("@/utils/measureInWindow", () => ({ measureInWindow: () => Promise.resolve(null) }));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/utils/location", () => ({
  ...jest.requireActual("@/utils/location"),
  checkLocationPermission: jest.fn(),
}));

const mockPicker: { onEnterCoordinates?: () => void } = {};
jest.mock("@/components/location/CityPicker", () => {
  const CityPickerStub = (props: { onEnterCoordinates?: () => void }) => {
    mockPicker.onEnterCoordinates = props.onEnterCoordinates;
    return null;
  };
  return { __esModule: true, default: CityPickerStub };
});
jest.mock("@/components/location/CoordinateEntry", () => ({
  __esModule: true,
  default: () => null,
}));

const COLUMN: OnboardingStepId[] = [S.WELCOME, S.CITY, S.TIMES, S.ALERTS];
let mockColumn = COLUMN;
jest.mock("@/components/onboarding/flow/useOnboardingColumn", () => ({
  ...jest.requireActual("@/components/onboarding/flow/useOnboardingColumn"),
  useOnboardingColumn: () => mockColumn,
}));

const t = i18n.t.bind(i18n);
const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const handlers: (() => boolean | null | undefined)[] = [];

const continueShown = () => screen.queryByTestId(ONBOARDING_PART.CONTINUE) !== null;
const heading = (key: string) => screen.getByRole("header", { name: new RegExp(t(key)) });
const pressFrameBack = () => user.press(screen.getByTestId(ONBOARDING_PART.BACK));
const pressHardwareBack = () => act(async () => void handlers.at(-1)?.());
const escape = () =>
  act(async () => {
    // userEvent has no accessibility actions, so the escape gesture is fired.
    fireEvent(screen.getByTestId(ONBOARDING_PART.FRAME), "accessibilityEscape");
  });
const renderAt = async (step: OnboardingStepId) => {
  useAppStore.setState({ onboardingStep: step });
  await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
};

const openPicker = () => user.press(screen.getByTestId(ONBOARDING_PART.CHOOSE_CITY));

beforeEach(async () => {
  jest.useFakeTimers();
  await act(() => i18n.changeLanguage(AppLocale.EN));
  delete mockPicker.onEnterCoordinates;
  // The phone's own read never answers: the step stays on its choice.
  jest.mocked(checkLocationPermission).mockReturnValue(never());
  handlers.length = 0;
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, handler) => {
    handlers.push(handler as () => boolean | null | undefined);
    return { remove: () => {} };
  });
  useAppStore.setState({ isFirstRun: true, onboardingCounted: null, locale: AppLocale.EN });
  mockColumn = COLUMN;
  // Loads never answer, so no city has its times stored.
  useLocationStore.setState({
    locationMode: LocationMode.MANUAL,
    manualLocation: null,
    manualLocationChosenAt: null,
    initializeLocation: () => never(),
  });
  usePrayerTimesStore.setState({
    todayTimings: null,
    usingDefaultLocation: false,
    loadPrayerTimesAtCurrentPlace: () => never(),
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("draws no Continue while the city picker shows; Skip stays", async () => {
  await renderAt(S.CITY);

  await openPicker();

  expect(heading("location.picker.title")).toBeOnTheScreen();
  expect(continueShown()).toBe(false);
  expect(screen.getByTestId(ONBOARDING_PART.SKIP)).toBeOnTheScreen();
});

it("walks back out of the sub-views on each trigger, then to the previous step", async () => {
  await renderAt(S.CITY);
  await openPicker();
  await act(async () => mockPicker.onEnterCoordinates?.());
  expect(heading("location.coordinates.title")).toBeOnTheScreen();

  await pressFrameBack();
  expect(heading("location.picker.title")).toBeOnTheScreen();

  await pressHardwareBack();
  expect(heading("onboarding.location.question")).toBeOnTheScreen();

  await escape();
  expect(heading("onboarding.welcome.title")).toBeOnTheScreen();
});

describe("leaving the city picker", () => {
  const MECCA: ManualLocation = {
    cityId: 1,
    name: "Mecca",
    names: { ar: null, ur: null, ms: null },
    region: null,
    countryCode: "SA",
    country: { name: "Saudi Arabia", names: { ar: null, ur: null, ms: null } },
    latitude: 21.4,
    longitude: 39.8,
    timezone: "Asia/Riyadh",
  };
  const cityKept = () => useLocationStore.getState().manualLocation !== null;

  it("keeps a city stored before the run", async () => {
    useLocationStore.setState({ manualLocation: MECCA, manualLocationChosenAt: Date.now() - 1 });
    await renderAt(S.CITY);
    await openPicker();

    await pressFrameBack();

    expect(cityKept()).toBe(true);
    expect(useLocationStore.getState().locationMode).toBe(LocationMode.MANUAL);
  });

  it("drops a city tried in this run", async () => {
    await renderAt(S.CITY);
    await openPicker();
    // A pick there stored its city, then its times failed to load.
    useLocationStore.setState({ manualLocation: MECCA, manualLocationChosenAt: Date.now() });

    await pressFrameBack();

    expect(cityKept()).toBe(false);
    expect(useLocationStore.getState().locationMode).toBe(LocationMode.DEVICE);
  });
});

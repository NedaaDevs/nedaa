// With the switch off, the place is found by three steps: the choice, the
// phone's question, then the fetch. Real steps, real flow.
import { act, screen, userEvent } from "@testing-library/react-native";

import { walkFor } from "@/components/onboarding/column";
import { OnboardingFlow } from "@/components/onboarding/flow/OnboardingFlow";
import {
  ONBOARDING_PART,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  STEP_LOCK_MS,
} from "@/constants/Onboarding";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { captureAppState } from "@/test-helpers/appStateMock";
import { never } from "@/test-helpers/promises";
import { renderWithTheme } from "@/test-helpers/theme";
import { checkLocationPermission, requestLocationPermission } from "@/utils/location";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("expo-widget", () => ({ reloadPrayerWidgets: jest.fn() }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/utils/alarmSupport", () => ({ phoneSupportsAlarms: () => true }));
jest.mock("@/services/databases", () => ({ initDatabases: () => Promise.resolve() }));
jest.mock("@/services/athkar-db", () => ({
  AthkarDB: { initialize: () => new Promise(() => {}) },
}));
jest.mock("@/utils/location", () => ({
  ...jest.requireActual("@/utils/location"),
  checkLocationPermission: jest.fn(),
  requestLocationPermission: jest.fn(),
}));

const t = i18n.t.bind(i18n);
const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
const pressMain = async (name: string) => {
  await pass(STEP_LOCK_MS);
  const main = screen.getByTestId(ONBOARDING_PART.CONTINUE);
  expect(main).toHaveAccessibleName(name);
  await user.press(main);
  await pass(0);
};
const mockFix = jest.fn(() => never());

beforeEach(async () => {
  jest.useFakeTimers();
  await act(() => i18n.changeLanguage(AppLocale.EN));
  captureAppState();
  jest.mocked(checkLocationPermission).mockResolvedValue({ granted: false, canAskAgain: true });
  jest.mocked(requestLocationPermission).mockResolvedValue({ granted: true });
  useAppStore.setState({
    isFirstRun: true,
    onboardingStep: S.LOCATION,
    onboardingCounted: null,
    locale: AppLocale.EN,
  });
  useLocationStore.setState({
    ...useLocationStore.getInitialState(),
    initializeLocation: mockFix,
  });
  usePrayerTimesStore.setState({
    todayTimings: null,
    usingDefaultLocation: false,
    refreshTimingsFromDb: async () => [],
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("walks the choice, the phone's question and the fetch, as three steps", async () => {
  expect(walkFor(ONBOARDING_PATH.FIRST_RUN).order).not.toContain(S.CITY);
  await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
  await pass(0);

  expect(
    screen.getByRole("radio", { name: new RegExp(t("onboarding.location.automatic")) })
  ).toBeOnTheScreen();
  await pressMain(t("onboarding.continue"));

  expect(screen.getByText(t("onboarding.locationPermission.title"))).toBeOnTheScreen();
  await pressMain(t("onboarding.locationPermission.allow"));

  expect(requestLocationPermission).toHaveBeenCalledTimes(1);
  expect(screen.getByText(t("onboarding.fetch.title"))).toBeOnTheScreen();
  expect(mockFix).toHaveBeenCalledTimes(1);
});

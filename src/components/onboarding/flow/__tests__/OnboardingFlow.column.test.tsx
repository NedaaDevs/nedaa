// The real column hook: steps that change its inputs, then advance.
import { useState } from "react";
import { TextInput } from "react-native";
import { act, screen, userEvent, waitFor } from "@testing-library/react-native";
import { PermissionStatus } from "expo-notifications";

import { OnboardingFlow } from "@/components/onboarding/flow/OnboardingFlow";
import { WelcomeStep } from "@/components/onboarding/flow/steps/WelcomeStep";
import { APP_STATE } from "@/constants/AppState";
import { E2E_ID } from "@/constants/E2E";
import {
  ONBOARDING_PART,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  STEP_LOCK_MS,
  isOnboardingStepId,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import i18n from "@/localization/i18n";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { captureAppState, emitAppState } from "@/test-helpers/appStateMock";
import {
  currentStep,
  propsOf,
  realSteps,
  resetStepStubs,
  STEP_STUB_PREFIX,
  stubMounts,
} from "@/test-helpers/onboardingStepStubs";
import { RIYADH_DAY } from "@/test-helpers/prayerDay";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { phoneSupportsAlarms } from "@/utils/alarmSupport";
import { checkLocationPermission } from "@/utils/location";
import { checkPermissions } from "@/utils/notifications";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("@/services/databases", () => ({ initDatabases: () => Promise.resolve() }));
jest.mock("@/utils/location", () => ({
  ...jest.requireActual("@/utils/location"),
  checkLocationPermission: jest.fn(),
}));
jest.mock("@/utils/notifications", () => ({
  ...jest.requireActual("@/utils/notifications"),
  checkPermissions: jest.fn(),
}));
jest.mock("@/utils/alarmSupport", () => ({ phoneSupportsAlarms: jest.fn() }));

jest.mock("@/components/ui/sky-background", () => {
  const { createElement: h, Fragment } = jest.requireActual("react");
  return {
    ...jest.requireActual("@/components/ui/sky-background"),
    SkyBackground: ({ children }: { children?: unknown }) => h(Fragment, null, children),
  };
});
jest.mock("@/components/onboarding/flow/steps", () =>
  jest.requireActual("@/test-helpers/onboardingStepStubs")
);

const mockGrants = { location: false, notifications: false };
let mockNow = 0;

const renderFlow = async () => {
  await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
  await screen.findByTestId(new RegExp(`^${STEP_STUB_PREFIX}`));
};
/** An iOS system prompt closing: the app goes inactive, then active. */
const returnToApp = async () => {
  mockNow += STEP_LOCK_MS;
  await act(async () => emitAppState(APP_STATE.INACTIVE, APP_STATE.ACTIVE));
};

describe("OnboardingFlow with the real column", () => {
  beforeEach(async () => {
    await act(() => i18n.changeLanguage(AppLocale.EN));
    mockGrants.location = false;
    mockGrants.notifications = false;
    mockNow = 1_000;
    jest.spyOn(Date, "now").mockImplementation(() => mockNow);
    captureAppState();
    jest
      .mocked(checkLocationPermission)
      .mockImplementation(async () => ({ granted: mockGrants.location, canAskAgain: true }));
    jest.mocked(checkPermissions).mockImplementation(async () => ({
      status: mockGrants.notifications ? PermissionStatus.GRANTED : PermissionStatus.UNDETERMINED,
    }));
    jest.mocked(phoneSupportsAlarms).mockReturnValue(true);
    useAppStore.setState({
      isFirstRun: true,
      onboardingStep: null,
      onboardingCounted: null,
      locale: AppLocale.EN,
    });
    useLocationStore.setState({
      locationMode: LocationMode.DEVICE,
      manualLocation: null,
      lastKnownCoords: null,
    });
    usePrayerTimesStore.setState({
      todayTimings: null,
      usingDefaultLocation: false,
      // The stored days are today's: the roll at the start keeps them.
      refreshTimingsFromDb: async () => [],
    });
    useAlarmSettingsStore.setState(useAlarmSettingsStore.getInitialState());
    resetStepStubs();
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("counts a session change made before onNext: the language step is inserted", async () => {
    await renderFlow();

    await act(async () => {
      propsOf(S.WELCOME).setSession({ languageRequested: true });
      propsOf(S.WELCOME).onNext();
    });

    expect(currentStep()).toBe(S.LANGUAGE);
  });

  // The language list was only visited: Get Started withdraws the request.
  it("Get Started after a language visit goes to the first counted page, not the list", async () => {
    realSteps.set(S.WELCOME, WelcomeStep);
    await renderFlow();

    await userEvent.press(screen.getByRole("link"));
    expect(currentStep()).toBe(S.LANGUAGE);
    mockNow += STEP_LOCK_MS;
    await userEvent.press(screen.getByTestId(ONBOARDING_PART.BACK));
    expect(currentStep()).toBe(S.WELCOME);

    await userEvent.press(screen.getByTestId(E2E_ID.ONBOARDING_GET_STARTED));

    expect(currentStep()).toBe(S.CITY);
  });

  describe("through a fold and a turn", () => {
    const TYPED = "typed-answer";
    /** A step whose answer lives in its own state, as a typed field's does. */
    const TypingStep = () => {
      const [value, setValue] = useState("");
      return <TextInput testID={TYPED} value={value} onChangeText={setValue} />;
    };
    const turned = (window: { width: number; height: number }) => ({
      width: window.height,
      height: window.width,
    });
    // Phone, open, turned, closed, a turned tablet, then the phone again.
    const WINDOW_PATH = [
      WINDOWS.duoInner,
      turned(WINDOWS.duoInner),
      WINDOWS.duoOuter,
      turned(WINDOWS.ipad11),
      WINDOWS.freeForm,
      PHONE,
    ];
    afterEach(() => setWindow(PHONE));

    it("keeps the same step, its answers and the session", async () => {
      realSteps.set(S.CITY, TypingStep);
      await renderFlow();
      mockNow += STEP_LOCK_MS;
      await act(async () => propsOf(S.WELCOME).onNext());
      expect(currentStep()).toBe(S.CITY);
      await act(async () => propsOf(S.CITY).setSession({ calculationChanged: true }));
      await userEvent.type(screen.getByTestId(TYPED), "Makkah");
      const progress = propsOf(S.CITY).progress;

      for (const window of WINDOW_PATH) {
        await setWindow(window);
        expect(currentStep()).toBe(S.CITY);
        expect(screen.getByTestId(TYPED)).toHaveProp("value", "Makkah");
      }

      expect(stubMounts[S.CITY]).toBe(1);
      expect(propsOf(S.CITY).session.calculationChanged).toBe(true);
      expect(propsOf(S.CITY).progress).toBe(progress);
    });
  });

  describe("on the upgrade path", () => {
    const renderUpgrade = async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.UPGRADE} />);
      await screen.findByTestId(new RegExp(`^${STEP_STUB_PREFIX}`));
    };
    /** The step on screen moves on, as its own button would. */
    const moveOn = async () => {
      const at = currentStep();
      if (!isOnboardingStepId(at)) throw new Error(`no step id: ${at}`);
      mockNow += STEP_LOCK_MS;
      await act(async () => propsOf(at).onNext());
    };
    const walkTo = async (id: OnboardingStepId) => {
      while (currentStep() !== id) await moveOn();
    };

    beforeEach(() => {
      useAppStore.setState({ isFirstRun: false, upgradePath: UPGRADE_PATH_STATE.PENDING });
      useLocationStore.setState({ lastKnownCoords: { latitude: 21.4, longitude: 39.8 } });
      usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY });
    });

    // A no in this run keeps the step, so its answer stays on screen.
    it("keeps the alerts step after a no on the path", async () => {
      await renderUpgrade();
      await walkTo(S.ALERTS);

      jest
        .mocked(checkPermissions)
        .mockClear()
        .mockResolvedValue({ status: PermissionStatus.DENIED });
      await returnToApp();
      await waitFor(() => expect(checkPermissions).toHaveBeenCalledTimes(1));

      expect(currentStep()).toBe(S.ALERTS);
    });

    it("asks a user who said no in 2.x nothing about alerts", async () => {
      jest.mocked(checkPermissions).mockResolvedValue({ status: PermissionStatus.DENIED });
      await renderUpgrade();
      while (useAppStore.getState().upgradePath !== UPGRADE_PATH_STATE.DONE) await moveOn();

      expect(stubMounts[S.ALERTS]).toBeUndefined();
    });
  });
});

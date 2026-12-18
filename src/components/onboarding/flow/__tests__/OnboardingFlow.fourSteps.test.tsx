// The four-step first run and the two-page upgrade path, with the switch on:
// the real column, and stubs for the steps.
import { PixelRatio } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";
import { PermissionStatus } from "expo-notifications";

import { OnboardingFlow } from "@/components/onboarding/flow/OnboardingFlow";
import { APP_STATE } from "@/constants/AppState";
import {
  NATIVE_READ_TIMEOUT_MS,
  ONBOARDING_HYDRATION_TIMEOUT_MS,
  ONBOARDING_PART,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  STEP_LOCK_MS,
  isOnboardingStepId,
  type OnboardingPath,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { AppLocale, TextSize } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import { DownloadStatus, MushafVersion } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { getStartMajor } from "@/services/firstVersion";
import { canRunEngine } from "@/services/quran-engine/engineSupport";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { captureAppState, emitAppState } from "@/test-helpers/appStateMock";
import { clearHaptics, firedHaptics } from "@/test-helpers/hapticMock";
import { holdHydration } from "@/test-helpers/hydration";
import {
  currentStep,
  propsOf,
  resetStepStubs,
  STEP_STUB_PREFIX,
} from "@/test-helpers/onboardingStepStubs";
import { never } from "@/test-helpers/promises";
import { renderWithTheme } from "@/test-helpers/theme";
import { alarmSupport, phoneSupportsAlarms } from "@/utils/alarmSupport";
import { AppLogger } from "@/utils/appLogger";
import { checkLocationPermission } from "@/utils/location";
import { checkPermissions } from "@/utils/notifications";
import { mayCountUsage } from "@/utils/usageCounting";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/databases", () => ({ initDatabases: () => Promise.resolve() }));
jest.mock("@/services/firstVersion", () => ({ getStartMajor: jest.fn() }));
jest.mock("@/services/quran-engine/engineSupport", () => ({
  ...jest.requireActual("@/services/quran-engine/engineSupport"),
  canRunEngine: jest.fn(),
}));
jest.mock("@/utils/location", () => ({
  ...jest.requireActual("@/utils/location"),
  checkLocationPermission: jest.fn(),
}));
jest.mock("@/utils/notifications", () => ({
  ...jest.requireActual("@/utils/notifications"),
  checkPermissions: jest.fn(),
}));
jest.mock("@/utils/alarmSupport", () => ({
  alarmSupport: jest.fn(),
  phoneSupportsAlarms: jest.fn(),
}));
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

const { FIRST_RUN, UPGRADE } = ONBOARDING_PATH;
const MAKKAH = { latitude: 21.4, longitude: 39.8 };
const EDITION = {
  [MushafVersion.V2]: { status: DownloadStatus.COMPLETE, progress: null },
};
let mockNow = 0;
let alertStatus: PermissionStatus = PermissionStatus.UNDETERMINED;

const afterTheLock = () => {
  mockNow += STEP_LOCK_MS;
};
const renderFlow = async (path: OnboardingPath = FIRST_RUN) => {
  const view = await renderWithTheme(<OnboardingFlow path={path} />);
  await screen.findByTestId(new RegExp(`^${STEP_STUB_PREFIX}`));
  return view;
};
const onScreen = () => {
  const id = currentStep();
  if (!isOnboardingStepId(id)) throw new Error(`no step id: ${id}`);
  return id;
};
/** The step on screen moves on, as its own button would. */
const moveOn = async () => {
  afterTheLock();
  await act(async () => propsOf(onScreen()).onNext());
};
const press = async (testID: string) => {
  afterTheLock();
  await userEvent.press(screen.getByTestId(testID));
};
const count = () =>
  screen.queryByTestId(ONBOARDING_PART.PROGRESS, { includeHiddenElements: true })?.props.children;
/** Each step in turn with its count, until `ended` says the walk is over. */
const walkToTheEnd = async (ended: () => boolean) => {
  const seen: [OnboardingStepId, unknown][] = [];
  while (!ended() && seen.length < 10) {
    seen.push([onScreen(), count()]);
    await moveOn();
  }
  return seen;
};
const firstRunDone = () => !useAppStore.getState().isFirstRun;
const upgradeDone = () => useAppStore.getState().upgradePath === UPGRADE_PATH_STATE.DONE;
/** The phone's answer to the alerts question, read as its dialog closes. */
const answerAlerts = async (status: PermissionStatus) => {
  alertStatus = status;
  afterTheLock();
  await act(async () => emitAppState(APP_STATE.INACTIVE, APP_STATE.ACTIVE));
};

beforeEach(async () => {
  await act(() => i18n.changeLanguage(AppLocale.EN));
  mockNow = 1_000;
  alertStatus = PermissionStatus.UNDETERMINED;
  jest.spyOn(Date, "now").mockImplementation(() => mockNow);
  captureAppState();
  jest.mocked(checkLocationPermission).mockResolvedValue({ granted: false, canAskAgain: true });
  jest.mocked(checkPermissions).mockImplementation(async () => ({ status: alertStatus }));
  jest.mocked(alarmSupport).mockResolvedValue(true);
  jest.mocked(phoneSupportsAlarms).mockReturnValue(true);
  jest.mocked(getStartMajor).mockReset().mockReturnValue(2);
  jest.mocked(canRunEngine).mockReset().mockReturnValue(true);
  useAppStore.setState({
    isFirstRun: true,
    onboardingStep: null,
    onboardingCounted: null,
    upgradePath: UPGRADE_PATH_STATE.PENDING,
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
    refreshTimingsFromDb: async () => [],
  });
  useAlarmSettingsStore.setState(useAlarmSettingsStore.getInitialState());
  useQuranStore.setState({ currentVersion: MushafVersion.V2, versionDownloads: EDITION });
  usePreferencesStore.setState(usePreferencesStore.getInitialState());
  clearHaptics();
  resetStepStubs();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("a new person", () => {
  it("walks Welcome and four counted steps, then Today", async () => {
    await renderFlow();

    expect(await walkToTheEnd(firstRunDone)).toEqual([
      [S.WELCOME, undefined],
      [S.CITY, "1 of 4"],
      [S.TIMES, "2 of 4"],
      [S.ALERTS, "3 of 4"],
      [S.ALARMS, "4 of 4"],
    ]);
  });

  // A phone under load can leave every native read without an answer.
  it("keeps the Alarms step and the count when no native read answers", async () => {
    jest.spyOn(AppLogger.create("app"), "w").mockImplementation(() => {});
    jest.mocked(alarmSupport).mockReturnValue(never());
    jest.mocked(checkLocationPermission).mockReturnValue(never());
    jest.mocked(checkPermissions).mockReturnValue(never());
    jest.useFakeTimers({ doNotFake: ["Date"] });
    try {
      await renderWithTheme(<OnboardingFlow path={FIRST_RUN} />);
      await act(() => jest.advanceTimersByTimeAsync(NATIVE_READ_TIMEOUT_MS));
    } finally {
      jest.useRealTimers();
    }

    expect(await walkToTheEnd(firstRunDone)).toEqual([
      [S.WELCOME, undefined],
      [S.CITY, "1 of 4"],
      [S.TIMES, "2 of 4"],
      [S.ALERTS, "3 of 4"],
      [S.ALARMS, "4 of 4"],
    ]);
  });

  it("keeps the total when the phone allows alerts half-way", async () => {
    await renderFlow();
    while (onScreen() !== S.ALERTS) await moveOn();

    await answerAlerts(PermissionStatus.GRANTED);

    expect([onScreen(), count()]).toEqual([S.ALERTS, "3 of 4"]);
    await moveOn();
    expect([onScreen(), count()]).toEqual([S.ALARMS, "4 of 4"]);
  });

  // Alerts is the last step here: allowing them must not send anyone back.
  it("finishes from Alerts once allowed, on a phone with no alarms", async () => {
    jest.mocked(alarmSupport).mockResolvedValue(false);
    jest.mocked(phoneSupportsAlarms).mockReturnValue(false);
    await renderFlow();
    while (onScreen() !== S.ALERTS) await moveOn();
    await answerAlerts(PermissionStatus.GRANTED);
    expect([onScreen(), count()]).toEqual([S.ALERTS, "3 of 3"]);

    await moveOn();

    expect(firstRunDone()).toBe(true);
  });

  it("draws the bars on the language page, with no count", async () => {
    await renderFlow();
    await act(async () => {
      propsOf(S.WELCOME).setSession({ languageRequested: true });
      propsOf(S.WELCOME).onNext();
    });

    expect(onScreen()).toBe(S.LANGUAGE);
    expect(count()).toBe("");
    await press(ONBOARDING_PART.CONTINUE);
    expect([onScreen(), count()]).toEqual([S.CITY, "1 of 4"]);
  });

  it("marks the last step's arrival like any other: no ready page follows", async () => {
    await renderFlow();
    while (onScreen() !== S.ALERTS) await moveOn();
    clearHaptics();

    await moveOn();

    expect(firedHaptics()).toHaveLength(1);
  });
});

describe("Skip", () => {
  it.each([S.CITY, S.TIMES, S.ALERTS, S.ALARMS])("from %s opens Today", async (step) => {
    useAppStore.setState({ onboardingStep: step });
    await renderFlow();
    // The step's own button acts; Skip leaves with nothing turned on.
    const turnOn = jest.fn();
    await act(async () => propsOf(step).setPrimary({ label: "Turn on", onPress: turnOn }));

    await press(ONBOARDING_PART.SKIP);

    expect(firstRunDone()).toBe(true);
    expect(turnOn).not.toHaveBeenCalled();
  });

  it("is held while the step is busy", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderFlow();
    await act(async () => propsOf(S.CITY).setBusy(true));

    await press(ONBOARDING_PART.SKIP);

    expect(firstRunDone()).toBe(false);
  });

  it("from the language page goes on to the city", async () => {
    await renderFlow();
    await act(async () => {
      propsOf(S.WELCOME).setSession({ languageRequested: true });
      propsOf(S.WELCOME).onNext();
    });

    await press(ONBOARDING_PART.SKIP);

    expect(onScreen()).toBe(S.CITY);
  });
});

describe("the line about counting", () => {
  const usageLine = () => screen.queryByTestId(ONBOARDING_PART.USAGE_LINE);
  const usageSeen = () => useQuranReaderStore.getState().usageNoteSeen;
  /** Each step's id while the line is on screen. */
  const stepsWithLine = async (ended: () => boolean) => {
    const withLine: OnboardingStepId[] = [];
    while (!ended() && withLine.length < 10) {
      if (usageLine()) withLine.push(onScreen());
      // Nothing is counted while the walk is still on screen.
      expect(mayCountUsage()).toBe(false);
      await moveOn();
    }
    return withLine;
  };

  beforeEach(() => useQuranReaderStore.setState({ usageNoteSeen: false }));

  it("is on a new person's last step, and counting waits until they leave it", async () => {
    await renderFlow();

    expect(await stepsWithLine(firstRunDone)).toEqual([S.ALARMS]);
    expect(usageSeen()).toBe(true);
    expect(mayCountUsage()).toBe(true);
  });

  it("is on the last page of the walk from 2.x", async () => {
    alertStatus = PermissionStatus.GRANTED;
    useAppStore.setState({ isFirstRun: false });
    useLocationStore.setState({ lastKnownCoords: MAKKAH });
    await renderFlow(UPGRADE);

    expect(await stepsWithLine(upgradeDone)).toEqual([S.READER]);
    expect(usageSeen()).toBe(true);
  });

  it("is shown by a Skip from the last step", async () => {
    useAppStore.setState({ onboardingStep: S.ALARMS });
    await renderFlow();
    expect(usageLine()).toBeOnTheScreen();

    await press(ONBOARDING_PART.SKIP);

    expect(usageSeen()).toBe(true);
  });

  // That person is never counted.
  it("stays unshown after a Skip from an earlier step", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderFlow();
    expect(usageLine()).toBeNull();

    await press(ONBOARDING_PART.SKIP);

    expect(firstRunDone()).toBe(true);
    expect(usageSeen()).toBe(false);
    expect(mayCountUsage()).toBe(false);
  });

  it("is left out with counting off", async () => {
    usePreferencesStore.setState({ shareUsageStats: false });
    await renderFlow();

    expect(await stepsWithLine(firstRunDone)).toEqual([]);
    expect(usageSeen()).toBe(false);
  });
});

describe("after the app closes half-way", () => {
  it("a new person resumes at the furthest step reached", async () => {
    const view = await renderFlow();
    while (onScreen() !== S.ALERTS) await moveOn();
    await press(ONBOARDING_PART.BACK);
    expect(onScreen()).toBe(S.TIMES);
    await view.unmount();
    resetStepStubs();

    await renderFlow();

    expect([onScreen(), count()]).toEqual([S.ALERTS, "3 of 4"]);
    expect(firstRunDone()).toBe(false);
  });

  it("a new person sees the same total when alerts were allowed meanwhile", async () => {
    const view = await renderFlow();
    while (onScreen() !== S.ALERTS) await moveOn();
    await view.unmount();
    resetStepStubs();
    alertStatus = PermissionStatus.GRANTED;

    await renderFlow();

    expect([onScreen(), count()]).toEqual([S.ALERTS, "3 of 4"]);
  });

  it("counts afresh when the saved steps are none of this flow's", async () => {
    useAppStore.setState({ onboardingStep: S.CITY, onboardingCounted: [S.WHATS_NEW, S.READER] });
    await renderFlow();

    expect([onScreen(), count()]).toEqual([S.CITY, "1 of 4"]);
  });

  it("an upgrader starts again at the first page, still to be done", async () => {
    useAppStore.setState({ isFirstRun: false });
    useLocationStore.setState({ lastKnownCoords: MAKKAH });
    const view = await renderFlow(UPGRADE);
    await moveOn();
    expect(onScreen()).toBe(S.READER);
    await view.unmount();
    resetStepStubs();

    await renderFlow(UPGRADE);

    expect(onScreen()).toBe(S.WHATS_NEW);
    expect(upgradeDone()).toBe(false);
  });
});

describe("a person from 2.x", () => {
  beforeEach(() => {
    alertStatus = PermissionStatus.GRANTED;
    useAppStore.setState({ isFirstRun: false });
    useLocationStore.setState({ lastKnownCoords: MAKKAH });
  });
  const seen = async () => (await walkToTheEnd(upgradeDone)).map(([id]) => id);

  it("sees What is new, then the reader page, and is done", async () => {
    await renderFlow(UPGRADE);

    expect(await walkToTheEnd(upgradeDone)).toEqual([
      [S.WHATS_NEW, undefined],
      [S.READER, undefined],
    ]);
  });

  const bar = () => ({
    top: screen.queryByTestId(ONBOARDING_PART.TOP_BAR) !== null,
    track:
      screen.queryByTestId(ONBOARDING_PART.PROGRESS_FILL, { includeHiddenElements: true }) !== null,
    skip: screen.queryByTestId(ONBOARDING_PART.SKIP) !== null,
  });
  const BRAND_ONLY = { top: true, track: false, skip: false };
  const FULL = { top: true, track: true, skip: true };

  it("shows the brand and Continue on its two pages, and the full bar after them", async () => {
    alertStatus = PermissionStatus.UNDETERMINED;
    await renderFlow(UPGRADE);

    expect([onScreen(), bar()]).toEqual([S.WHATS_NEW, BRAND_ONLY]);
    expect(screen.getByTestId(ONBOARDING_PART.CONTINUE)).toBeOnTheScreen();
    await moveOn();
    expect([onScreen(), bar()]).toEqual([S.READER, BRAND_ONLY]);
    await moveOn();
    expect([onScreen(), bar()]).toEqual([S.ALERTS, FULL]);
  });

  it("leaves a first run's uncounted page with its track and Skip", async () => {
    useAppStore.setState({ isFirstRun: true });
    await renderFlow();
    await moveOn();

    expect(bar()).toEqual(FULL);
  });

  it("sees the reader page when the start was never recorded", async () => {
    jest.mocked(getStartMajor).mockReturnValue(null);
    await renderFlow(UPGRADE);

    expect(await seen()).toEqual([S.WHATS_NEW, S.READER]);
  });

  it.each<[string, () => void]>([
    ["started on 3", () => jest.mocked(getStartMajor).mockReturnValue(3)],
    ["has no 2.x Mushaf", () => useQuranStore.setState({ versionDownloads: {} })],
    [
      "has an edition other than the one the Classic reader opens",
      () => useQuranStore.setState({ currentVersion: MushafVersion.V1 }),
    ],
    [
      "has a Mushaf only part-way down",
      () =>
        useQuranStore.setState({
          versionDownloads: {
            [MushafVersion.V2]: { status: DownloadStatus.PAUSED, progress: null },
          },
        }),
    ],
    [
      "has a phone that cannot run the reader",
      () => jest.mocked(canRunEngine).mockReturnValue(false),
    ],
  ])("sees no reader page when the person %s", async (_, arrange) => {
    arrange();
    await renderFlow(UPGRADE);

    expect(await seen()).toEqual([S.WHATS_NEW]);
  });

  it("waits for the stored Mushaf editions before it decides", async () => {
    useQuranStore.setState({ versionDownloads: {} });
    const held = holdHydration(useQuranStore);
    try {
      await renderWithTheme(<OnboardingFlow path={UPGRADE} />);
      await act(async () => {});
      expect(screen.queryByTestId(new RegExp(`^${STEP_STUB_PREFIX}`))).toBeNull();

      useQuranStore.setState({ versionDownloads: EDITION });
      await act(async () => held.land());

      await screen.findByTestId(new RegExp(`^${STEP_STUB_PREFIX}`));
      expect(await seen()).toEqual([S.WHATS_NEW, S.READER]);
    } finally {
      held.restore();
    }
  });

  it("opens without the reader page, and says so in the log, when the editions never load", async () => {
    const warn = jest.spyOn(AppLogger.create("app"), "w").mockImplementation(() => {});
    useQuranStore.setState({ versionDownloads: {} });
    const held = holdHydration(useQuranStore);
    jest.useFakeTimers();
    try {
      await renderWithTheme(<OnboardingFlow path={UPGRADE} />);
      await act(() => jest.advanceTimersByTimeAsync(ONBOARDING_HYDRATION_TIMEOUT_MS));

      expect(onScreen()).toBe(S.WHATS_NEW);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
      held.restore();
    }
  });

  it("opens without the reader page when its facts cannot be read", async () => {
    const warn = jest.spyOn(AppLogger.create("app"), "w").mockImplementation(() => {});
    jest.mocked(getStartMajor).mockImplementation(() => {
      throw new Error("storage");
    });
    await renderFlow(UPGRADE);

    expect(await seen()).toEqual([S.WHATS_NEW]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("adds the city, times and alerts the phone lacks, counted on their own", async () => {
    alertStatus = PermissionStatus.UNDETERMINED;
    useLocationStore.setState({ lastKnownCoords: null });
    await renderFlow(UPGRADE);

    expect(await walkToTheEnd(upgradeDone)).toEqual([
      [S.WHATS_NEW, undefined],
      [S.READER, undefined],
      [S.CITY, "1 of 3"],
      [S.TIMES, "2 of 3"],
      [S.ALERTS, "3 of 3"],
    ]);
  });

  it("saves no first-run step and no counted steps", async () => {
    useLocationStore.setState({ lastKnownCoords: null });
    await renderFlow(UPGRADE);
    while (onScreen() !== S.TIMES) await moveOn();

    expect(useAppStore.getState().onboardingStep).toBeNull();
    expect(useAppStore.getState().onboardingCounted).toBeNull();
  });
});

describe("the text size at the start", () => {
  const largePhoneText = () => jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(3);

  it("follows a phone set to large text", async () => {
    largePhoneText();
    await renderFlow();

    expect(usePreferencesStore.getState().textSize).not.toBe(TextSize.DEFAULT);
  });

  it("stays as it is on a phone with normal text", async () => {
    jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(1);
    await renderFlow();

    expect(usePreferencesStore.getState().textSize).toBe(TextSize.DEFAULT);
  });

  it("keeps a size the person chose before", async () => {
    largePhoneText();
    usePreferencesStore.getState().setTextSize(TextSize.LARGE);
    await renderFlow();

    expect(usePreferencesStore.getState().textSize).toBe(TextSize.LARGE);
  });

  it("keeps a stored choice that loads after the flow opens", async () => {
    largePhoneText();
    const held = holdHydration(usePreferencesStore);
    try {
      await renderFlow();
      expect(usePreferencesStore.getState().textSize).toBe(TextSize.DEFAULT);

      usePreferencesStore.getState().setTextSize(TextSize.LARGE);
      await act(async () => held.land());

      expect(usePreferencesStore.getState().textSize).toBe(TextSize.LARGE);
    } finally {
      held.restore();
    }
  });

  // A write over a store that has not loaded would save the defaults.
  it("is left alone when the stored choices never load", async () => {
    largePhoneText();
    const held = holdHydration(usePreferencesStore);
    jest.useFakeTimers();
    try {
      await renderFlow();
      await act(() => jest.advanceTimersByTimeAsync(ONBOARDING_HYDRATION_TIMEOUT_MS));

      expect(usePreferencesStore.getState().textSize).toBe(TextSize.DEFAULT);
    } finally {
      jest.useRealTimers();
      held.restore();
    }
  });

  it("is left alone on the upgrade path: that person has a size already", async () => {
    largePhoneText();
    useAppStore.setState({ isFirstRun: false });
    await renderFlow(UPGRADE);

    expect(usePreferencesStore.getState().textSize).toBe(TextSize.DEFAULT);
  });
});

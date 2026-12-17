// The City step in the real flow and frame, with the switch on: every state a
// person can reach, and what the bars around it still allow.
import { AccessibilityInfo, StyleSheet } from "react-native";
import { act, screen, userEvent, within } from "@testing-library/react-native";

import { OnboardingGate } from "@/components/onboarding/flow/OnboardingGate";
import { APP_STATE } from "@/constants/AppState";
import { E2E_ID } from "@/constants/E2E";
import { FIX_SOURCE, LOCATION_FAILURE, type LocationFailure } from "@/constants/Location";
import {
  FETCH_ATTEMPT_TIMEOUT_MS,
  FETCH_RETRY_MS,
  ONBOARDING_PART,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  STEP_LOCK_MS,
} from "@/constants/Onboarding";
import { AppLocale, TextSize } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore, type LocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { captureAppState, emitAppState } from "@/test-helpers/appStateMock";
import {
  coordinatesStub,
  pickerStub,
  PLACE,
  resetPickerStubs,
  updateStub,
} from "@/test-helpers/cityPickerStubs";
import { controlProblems } from "@/test-helpers/controls";
import { layOut } from "@/test-helpers/layout";
import { RIYADH_DAY } from "@/test-helpers/prayerDay";
import { later, never } from "@/test-helpers/promises";
import { renderWithTheme } from "@/test-helpers/theme";
import type { PlaceRecord } from "@/types/location";
import { AppLogger } from "@/utils/appLogger";
import {
  checkLocationPermission,
  LOCATION_REQUEST_TIMEOUT_EXTENDED,
  readLocation,
  requestLocationPermission,
} from "@/utils/location";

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
jest.mock(
  "@/components/location/CityPicker",
  () => jest.requireActual("@/test-helpers/cityPickerStubs").cityPickerModule
);
jest.mock(
  "@/components/location/CoordinateEntry",
  () => jest.requireActual("@/test-helpers/cityPickerStubs").coordinateEntryModule
);
jest.mock(
  "@/hooks/useLocationUpdate",
  () => jest.requireActual("@/test-helpers/cityPickerStubs").locationUpdateModule
);
jest.mock("@/utils/location", () => ({
  ...jest.requireActual("@/utils/location"),
  checkLocationPermission: jest.fn(),
  requestLocationPermission: jest.fn(),
  readLocation: jest.fn(),
}));

const t = i18n.t.bind(i18n);
const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const FINDING = () => t("onboarding.fetch.locatingDevice");
const RIYADH = { city: "Riyadh", country: "Saudi Arabia" };

const fixAt = (latitude: number, longitude: number) => ({
  coords: {
    latitude,
    longitude,
    altitude: null,
    accuracy: 100,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: 1_750_000_000_000,
});

const mockFix = jest.fn(async (_wanted?: () => boolean) => {});
const mockAdopt = jest.fn(async (_wanted?: () => boolean) => {});
const mockLoad = jest.fn(async (_force?: boolean) => true);

/** What the phone's settings say now; the dialog's answer changes it. */
const phoneSays = (granted: boolean, canAskAgain: boolean) =>
  jest.mocked(checkLocationPermission).mockResolvedValue({ granted, canAskAgain });
/** The phone's dialog, answered yes or no; iOS then never asks again. */
const dialogAnswers = (granted: boolean, canAskAgain = false) =>
  jest.mocked(requestLocationPermission).mockImplementation(async () => {
    phoneSays(granted, canAskAgain);
    return { granted };
  });
const storeRiyadhTimes = () =>
  usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY, usingDefaultLocation: false });
const riyadhIsRead = () =>
  mockFix.mockImplementation(async () => {
    useLocationStore.setState({
      localizedLocation: RIYADH,
      lastKnownCoords: { latitude: 24.7, longitude: 46.7 },
    });
  });
/** The read finds Riyadh and its times land. */
const riyadhIsFound = () => {
  riyadhIsRead();
  mockLoad.mockImplementation(async () => {
    storeRiyadhTimes();
    return true;
  });
};
const JEDDAH = { city: "Jeddah", country: "Saudi Arabia" };
/** Jeddah as a place written over keeps it, until the new place's times land. */
const jeddahKept = (): PlaceRecord => {
  const { locationDetails } = useLocationStore.getState();
  return {
    coords: locationDetails.coords,
    address: null,
    timezone: locationDetails.timezone,
    fixSource: null,
    fixedAt: null,
    countryCode: null,
    localizedLocation: JEDDAH,
    localizedLocale: null,
    locationMode: LocationMode.DEVICE,
    manualLocation: null,
    manualLocationChosenAt: null,
  };
};
/** The place `state` holds, as a write over it keeps it until new times land. */
const keptOf = (state: LocationStore): PlaceRecord => ({
  ...jeddahKept(),
  localizedLocation: state.localizedLocation,
  locationMode: state.locationMode,
  manualLocation: state.manualLocation,
  manualLocationChosenAt: state.manualLocationChosenAt ?? null,
});
/** The phone's place, Jeddah, written over the city before it, which stays kept. */
const jeddahReplaces = () =>
  useLocationStore.setState((state) => ({
    previousPlace: state.previousPlace ?? keptOf(state),
    locationMode: LocationMode.DEVICE,
    manualLocation: null,
    localizedLocation: JEDDAH,
  }));
/** Jeddah's own day is stored, and the place settles on it. */
const jeddahTimesLand = () => {
  usePrayerTimesStore.setState({ todayTimings: { ...RIYADH_DAY }, usingDefaultLocation: false });
  useLocationStore.setState({ previousPlace: null });
};
/** Jeddah's times are stored, the place written since has not loaded yet. */
const writeOverJeddah = (place: Partial<LocationStore>) =>
  useLocationStore.setState({ previousPlace: jeddahKept(), ...place });
const storeFailure = (kind: LocationFailure) =>
  useLocationStore.setState((state) => ({
    locationDetails: { ...state.locationDetails, error: kind },
  }));
/** A failed read as the store reports it: the kind, then the throw. */
const throwFailure = (kind: LocationFailure) => {
  storeFailure(kind);
  throw new Error(kind);
};
const readFails = (kind: LocationFailure) =>
  mockFix.mockImplementation(async () => throwFailure(kind));
const pastDeadline = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const chooseRiyadhByHand = () => {
  useLocationStore.setState({
    locationMode: LocationMode.MANUAL,
    manualLocation: PLACE,
    manualLocationChosenAt: Date.now(),
    lastKnownCoords: { latitude: PLACE.latitude, longitude: PLACE.longitude },
  });
};

const settle = () => act(() => jest.advanceTimersByTimeAsync(0));
const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
/** The gate as the app root draws it, so an ended walk fades out like there. */
const FirstRun = () => {
  const open = useAppStore((state) => state.isFirstRun);
  return <OnboardingGate path={open ? ONBOARDING_PATH.FIRST_RUN : null}>{null}</OnboardingGate>;
};
const openStep = async (options?: Parameters<typeof renderWithTheme>[1]) => {
  const view = await renderWithTheme(<FirstRun />, options);
  await pass(STEP_LOCK_MS);
  return view;
};
const press = async (testID: string) => {
  await user.press(screen.getByTestId(testID));
  await settle();
};
const main = () => screen.getByTestId(ONBOARDING_PART.CONTINUE);
const pressMain = () => press(ONBOARDING_PART.CONTINUE);
const expectMain = (name: string) => expect(main()).toHaveAccessibleName(name);
const pressChoose = () => press(ONBOARDING_PART.CHOOSE_CITY);
const count = () =>
  screen.queryByTestId(ONBOARDING_PART.PROGRESS, { includeHiddenElements: true })?.props.children;
const place = (current: number) => t("onboarding.progress", { current, total: 4 });
const expectOnCity = () => expect(count()).toBe(place(1));
const expectMovedOn = () => expect(count()).toBe(place(2));
const spinners = () => main().queryAll((node) => node.type === "ActivityIndicator");
/** The view the flow focuses: a title spoken with the count. */
const heading = (title: string) =>
  screen.getByRole("header", { name: t("a11y.join", { first: title, second: place(1) }) });
const question = () => screen.queryByText(t("onboarding.location.question"));
const pickerTitle = () => screen.queryByText(t("location.picker.title"));
/** Both ways of trying have run: the try, the wait, and the silent retry. */
const bothTriesFail = () => pass(FETCH_RETRY_MS);
/** A search started over a city chosen by hand. */
const findInPlaceOfRiyadh = async () => {
  chooseRiyadhByHand();
  storeRiyadhTimes();
  const view = await openStep();
  await user.press(screen.getByRole("button", { name: t("onboarding.city.find") }));
  await settle();
  return view;
};
/** The failure view, after both tries of a pressed search. */
const openFailed = async (kind: LocationFailure = LOCATION_FAILURE.TIMEOUT, isRTL = false) => {
  readFails(kind);
  await openStep({ isRTL });
  await pressMain();
  await bothTriesFail();
};

let said: string[] = [];
const timesSaid = (line: string) => said.filter((spoken) => spoken === line).length;

beforeEach(async () => {
  jest.useFakeTimers();
  await act(() => i18n.changeLanguage(AppLocale.EN));
  captureAppState();
  said = [];
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation((line) => void said.push(line));
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
    .mockImplementation((line) => void said.push(line));
  jest.spyOn(AppLogger.create("prayertimes"), "w").mockImplementation(() => {});
  jest.mocked(requestLocationPermission).mockReset();
  jest.mocked(checkLocationPermission).mockReset();
  jest.mocked(readLocation).mockReset();
  phoneSays(false, true);
  dialogAnswers(true);
  mockFix.mockReset().mockResolvedValue(undefined);
  mockAdopt.mockReset().mockResolvedValue(undefined);
  mockLoad.mockReset().mockResolvedValue(true);
  resetPickerStubs();
  useAppStore.setState({
    isFirstRun: true,
    onboardingStep: S.CITY,
    onboardingCounted: null,
    locale: AppLocale.EN,
  });
  usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
  useLocationStore.setState({
    ...useLocationStore.getInitialState(),
    initializeLocation: mockFix,
    adoptDeviceLocation: mockAdopt,
  });
  usePrayerTimesStore.setState({
    todayTimings: null,
    usingDefaultLocation: false,
    timesSplit: false,
    loadPrayerTimesAtCurrentPlace: mockLoad,
    refreshTimingsFromDb: async () => [],
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("the first view", () => {
  it("offers both ways to a city and says the phone will ask", async () => {
    await openStep();

    expect(question()).toBeOnTheScreen();
    expect(screen.getByText(t("onboarding.city.body"))).toBeOnTheScreen();
    expect(screen.getByText(t("onboarding.city.why"))).toBeOnTheScreen();
    expectMain(t("onboarding.city.find"));
    expect(screen.getByRole("button", { name: t("onboarding.location.city") })).toBeOnTheScreen();
  });

  it("asks the phone nothing until the button is pressed", async () => {
    await openStep();

    expect(requestLocationPermission).not.toHaveBeenCalled();
    expect(mockFix).not.toHaveBeenCalled();
  });

  it("does not say the phone will ask when it already said yes", async () => {
    phoneSays(true, true);
    await openStep();

    expect(screen.queryByText(t("onboarding.city.why"))).toBeNull();
    expectMain(t("onboarding.city.find"));
  });
});

describe("before the phone's earlier answer is known", () => {
  type Check = ReturnType<typeof checkLocationPermission>;
  /** The flow's own check comes first, then the step's. */
  const stepChecks = (answer: Check) =>
    jest
      .mocked(checkLocationPermission)
      .mockReturnValue(answer)
      .mockResolvedValueOnce({ granted: false, canAskAgain: true });

  it("draws neither the question to come nor a way that may be shut", async () => {
    const check = later<Awaited<Check>>();
    stepChecks(check.promise);
    await openStep();

    expect(screen.queryByText(t("onboarding.city.why"))).toBeNull();
    expect(screen.queryByText(t("onboarding.city.body"))).toBeNull();
    expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
    expect(screen.getByTestId(ONBOARDING_PART.CHOOSE_CITY)).toBeEnabled();

    check.release({ granted: false, canAskAgain: false });
    await settle();
    expectMain(t("onboarding.location.city"));
  });

  it("leaves reader focus where the arrival put it when the answer is a no", async () => {
    const check = later<Awaited<Check>>();
    stepChecks(check.promise);
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    await openStep();
    await layOut(heading(t("onboarding.location.question")));
    expect(focus).toHaveBeenCalledTimes(1);

    check.release({ granted: false, canAskAgain: false });
    await settle();
    expectMain(t("onboarding.location.city"));
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it("moves reader focus to the list's title, and back to the question", async () => {
    stepChecks(never());
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    await openStep();
    await layOut(heading(t("onboarding.location.question")));
    focus.mockClear();

    await pressChoose();
    await layOut(heading(t("location.picker.title")));
    expect(focus).toHaveBeenCalledTimes(1);

    await press(ONBOARDING_PART.BACK);
    await layOut(heading(t("onboarding.location.question")));
    expect(focus).toHaveBeenCalledTimes(2);
  });

  it("keeps Continue for a city already set, with no offer to find another", async () => {
    stepChecks(never());
    chooseRiyadhByHand();
    storeRiyadhTimes();
    await openStep();

    expectMain(t("onboarding.continue"));
    expect(screen.queryByRole("button", { name: t("onboarding.city.find") })).toBeNull();
  });

  it("hides the frame's button again when the list closes", async () => {
    stepChecks(never());
    await openStep();
    await pressChoose();
    expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
    await press(ONBOARDING_PART.BACK);

    expect(question()).toBeOnTheScreen();
    expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
  });
});

describe("the phone's question", () => {
  it("starts no search when its answer comes after the step has gone", async () => {
    const answer = later<{ granted: boolean }>();
    jest.mocked(requestLocationPermission).mockReturnValue(answer.promise);
    const { unmount } = await openStep();
    await pressMain();
    await unmount();
    phoneSays(true, true);
    answer.release({ granted: true });
    await settle();

    expect(mockFix).not.toHaveBeenCalled();
  });

  it("holds Back and Skip while it is open, and starts no search yet", async () => {
    jest.mocked(requestLocationPermission).mockReturnValue(never());
    await openStep();
    await pressMain();

    expect(main()).toBeDisabled();
    expect(screen.getByTestId(ONBOARDING_PART.SKIP)).toBeDisabled();
    expect(mockFix).not.toHaveBeenCalled();
  });

  it("is opened once by a double press", async () => {
    jest.mocked(requestLocationPermission).mockReturnValue(never());
    await openStep();
    await pressMain();
    await pressMain();

    expect(requestLocationPermission).toHaveBeenCalledTimes(1);
  });
});

describe("finding", () => {
  beforeEach(() => {
    mockFix.mockReturnValue(never());
  });

  it("waits on the same screen, with the button saying so", async () => {
    await openStep();
    await pressMain();

    expect(question()).toBeOnTheScreen();
    expect(screen.getByText(t("onboarding.city.why"))).toBeOnTheScreen();
    expectMain(FINDING());
    expectOnCity();
  });

  it("starts one search, however often the button is pressed", async () => {
    await openStep();
    await pressMain();
    await pressMain();

    expect(mockFix).toHaveBeenCalledTimes(1);
    expect(requestLocationPermission).toHaveBeenCalledTimes(1);
  });

  it("leaves Skip, Back and the list open", async () => {
    await openStep();
    await pressMain();

    for (const id of [ONBOARDING_PART.SKIP, ONBOARDING_PART.BACK, ONBOARDING_PART.CHOOSE_CITY]) {
      expect(screen.getByTestId(id)).toBeEnabled();
    }
  });

  it("shows the button at work, and readers hear it as busy", async () => {
    await openStep();
    await pressMain();

    expect(main()).toBeDisabled();
    expect(main()).toBeBusy();
    expect(spinners()).toHaveLength(1);
  });

  it("gives the button back when the search fails and is left", async () => {
    mockFix.mockRejectedValue(new Error("timeout"));
    await openStep();
    await pressMain();
    await pass(FETCH_RETRY_MS);
    await press(ONBOARDING_PART.BACK);

    expect(main()).toBeEnabled();
    expect(main()).not.toBeBusy();
    expect(spinners()).toHaveLength(0);
  });

  it("is said once", async () => {
    await openStep();
    await pressMain();
    await act(async () => emitAppState(APP_STATE.INACTIVE, APP_STATE.ACTIVE));
    await settle();

    expect(timesSaid(FINDING())).toBe(1);
  });

  it("keeps reader focus on the button that is working", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    await openStep();
    await layOut(heading(t("onboarding.location.question")));
    focus.mockClear();
    await pressMain();

    expect(focus).not.toHaveBeenCalled();
  });
});

describe("found", () => {
  it("moves on once the city's times are stored", async () => {
    riyadhIsFound();
    await openStep();
    await pressMain();

    expectMovedOn();
    expect(mockLoad).toHaveBeenCalledWith(true);
  });

  it("finds it on the silent second try", async () => {
    mockFix.mockRejectedValueOnce(new Error("timeout"));
    await openStep();
    await pressMain();
    expectMain(FINDING());
    riyadhIsFound();
    await pass(FETCH_RETRY_MS);

    expectMovedOn();
  });

  it("starts the retry's load once the first try's load has ended", async () => {
    riyadhIsRead();
    const first = later<boolean>();
    mockLoad
      .mockImplementationOnce(() => first.promise)
      .mockImplementation(async () => {
        storeRiyadhTimes();
        return true;
      });
    await openStep();
    await pressMain();
    await pass(FETCH_ATTEMPT_TIMEOUT_MS + FETCH_RETRY_MS);
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expectMain(FINDING());

    first.release(false);
    await settle();

    expect(mockLoad).toHaveBeenCalledTimes(2);
    expectMovedOn();
  });

  it("names the city on a return, and Continue keeps it without a new search", async () => {
    useLocationStore.setState({ localizedLocation: RIYADH });
    riyadhIsFound();
    await mockFix();
    storeRiyadhTimes();
    mockFix.mockClear();
    await openStep();

    expect(screen.getByText(t("place.name", RIYADH))).toBeOnTheScreen();
    expectMain(t("onboarding.continue"));
    await pressMain();
    expectMovedOn();
    expect(mockFix).not.toHaveBeenCalled();
    expect(requestLocationPermission).not.toHaveBeenCalled();
  });

  it("reads the phone before it lets go of a city chosen by hand", async () => {
    chooseRiyadhByHand();
    storeRiyadhTimes();
    await openStep();
    await user.press(screen.getByRole("button", { name: t("onboarding.city.find") }));
    await settle();

    expect(mockAdopt).toHaveBeenCalledTimes(1);
    expect(mockFix).not.toHaveBeenCalled();
    expectMovedOn();
  });

  it("keeps the pressed button, at work, and the chosen city for the whole search", async () => {
    const times = later();
    const read = later();
    mockAdopt.mockImplementation(async () => {
      await read.promise;
      jeddahReplaces();
    });
    mockLoad.mockImplementation(async () => {
      await times.promise;
      jeddahTimesLand();
      return true;
    });
    chooseRiyadhByHand();
    storeRiyadhTimes();
    await openStep();
    const button = () => screen.getByRole("button", { name: t("onboarding.city.find") });
    const pressed = button();
    const expectHeld = () => {
      expect(button()).toBe(pressed);
      expect(button()).toBeBusy();
      expect(button()).toBeDisabled();
      expect(screen.getByText(t("place.name", RIYADH))).toBeOnTheScreen();
      expectMain(FINDING());
    };
    await user.press(pressed);
    await settle();
    expectHeld();

    // The phone's place is in the store; its times are still on the way.
    read.release();
    await settle();
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expectHeld();

    times.release();
    await settle();
    expectMovedOn();
  });

  it("says that finding a city replaces the chosen one", async () => {
    chooseRiyadhByHand();
    storeRiyadhTimes();
    await openStep();

    expect(screen.getByRole("button", { name: t("onboarding.city.find") })).toHaveProp(
      "accessibilityHint",
      t("a11y.onboarding.findCityHint")
    );
  });

  it("waits out one slow read in place of a chosen city, with no second beside it", async () => {
    const read = later();
    mockAdopt.mockImplementation(async () => {
      await read.promise;
      jeddahReplaces();
    });
    mockLoad.mockImplementation(async () => {
      jeddahTimesLand();
      return true;
    });
    await findInPlaceOfRiyadh();
    await pass(LOCATION_REQUEST_TIMEOUT_EXTENDED - 1);
    expect(mockAdopt).toHaveBeenCalledTimes(1);
    expectMain(FINDING());
    read.release();
    await settle();

    expectMovedOn();
  });

  // The chosen city's day stays stored; only the new place's own day counts.
  it("stays when the new place's times never land", async () => {
    mockAdopt.mockImplementation(async () => {
      jeddahReplaces();
    });
    await findInPlaceOfRiyadh();
    await bothTriesFail();

    expect(screen.getByText(t("onboarding.fetch.errorTitle"))).toBeOnTheScreen();
    expectOnCity();
  });

  it("does not follow a long read that timed out with a second one", async () => {
    mockAdopt.mockImplementation(async () => {
      await pastDeadline(LOCATION_REQUEST_TIMEOUT_EXTENDED);
      throwFailure(LOCATION_FAILURE.TIMEOUT);
    });
    await findInPlaceOfRiyadh();
    await pass(LOCATION_REQUEST_TIMEOUT_EXTENDED + FETCH_RETRY_MS);

    expect(screen.getByText(t("onboarding.fetch.errorTitle"))).toBeOnTheScreen();
    expect(mockAdopt).toHaveBeenCalledTimes(1);
  });

  it("keeps the chosen city and the way on when the phone says no", async () => {
    dialogAnswers(false);
    chooseRiyadhByHand();
    storeRiyadhTimes();
    await openStep();
    await user.press(screen.getByRole("button", { name: t("onboarding.city.find") }));
    await settle();

    expect(screen.getByText(t("onboarding.city.denied"))).toBeOnTheScreen();
    expect(screen.getByText(t("place.name", RIYADH))).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: t("onboarding.city.find") })).toBeNull();
    await pressMain();
    expectMovedOn();
  });
});

describe("the phone said no", () => {
  beforeEach(() => {
    dialogAnswers(false);
  });

  it("makes the list the one way in, and says why once", async () => {
    await openStep();
    await pressMain();

    expect(screen.getByText(t("onboarding.city.denied"))).toBeOnTheScreen();
    expect(screen.queryByText(t("onboarding.city.why"))).toBeNull();
    expect(screen.queryByText(t("onboarding.city.body"))).toBeNull();
    expectMain(t("onboarding.location.city"));
    expect(screen.queryByTestId(ONBOARDING_PART.CHOOSE_CITY)).toBeNull();
    expect(timesSaid(t("onboarding.city.denied"))).toBe(1);
    expect(mockFix).not.toHaveBeenCalled();

    await pressMain();
    expect(pickerTitle()).toBeOnTheScreen();
  });

  it("moves reader focus once to the step's title, and once to the list's", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    await openStep();
    await layOut(heading(t("onboarding.location.question")));
    focus.mockClear();
    await pressMain();
    expectMain(t("onboarding.location.city"));
    expect(focus).toHaveBeenCalledTimes(1);

    await pressMain();
    await layOut(heading(t("location.picker.title")));
    expect(focus).toHaveBeenCalledTimes(2);
  });

  it("is not said again each time the list closes", async () => {
    await openStep();
    await pressMain();
    await pressMain();
    await press(ONBOARDING_PART.BACK);
    await pressMain();
    await press(ONBOARDING_PART.BACK);

    expect(screen.getByText(t("onboarding.city.denied"))).toBeOnTheScreen();
    expect(timesSaid(t("onboarding.city.denied"))).toBe(1);
  });

  it("leaves the search open on Android until the second no", async () => {
    dialogAnswers(false, true);
    await openStep();
    await pressMain();

    expect(screen.getByText(t("onboarding.city.denied"))).toBeOnTheScreen();
    expect(screen.queryByText(t("onboarding.city.why"))).toBeNull();
    expectMain(t("onboarding.city.find"));
    expect(screen.getByTestId(ONBOARDING_PART.CHOOSE_CITY)).toBeEnabled();

    dialogAnswers(false);
    await pressMain();
    expectMain(t("onboarding.location.city"));
    expect(screen.queryByTestId(ONBOARDING_PART.CHOOSE_CITY)).toBeNull();
    expect(timesSaid(t("onboarding.city.denied"))).toBe(1);
  });

  it("opens that way when the phone was asked before and cannot ask again", async () => {
    phoneSays(false, false);
    await openStep();

    expect(screen.getByText(t("onboarding.city.denied"))).toBeOnTheScreen();
    expectMain(t("onboarding.location.city"));
  });

  it("offers the search again once location is turned on in Settings", async () => {
    await openStep();
    await pressMain();
    phoneSays(true, true);
    await act(async () => emitAppState(APP_STATE.BACKGROUND, APP_STATE.ACTIVE));
    await settle();

    expect(screen.queryByText(t("onboarding.city.denied"))).toBeNull();
    expectMain(t("onboarding.city.find"));
  });
});

describe("a failure", () => {
  it.each([
    [LOCATION_FAILURE.TIMEOUT, "location.failure.notFound.title"],
    [LOCATION_FAILURE.SERVICES_OFF, "location.failure.servicesOff.title"],
  ] as const)("names a read that failed: %s", async (kind, title) => {
    await openFailed(kind);

    expect(screen.getByText(t("onboarding.fetch.errorTitle"))).toBeOnTheScreen();
    expect(screen.getByText(t(title))).toBeOnTheScreen();
    expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
    expectOnCity();
  });

  it("names the city whose times did not load after a good read", async () => {
    riyadhIsRead();
    mockLoad.mockRejectedValue(new Error("offline"));
    await openStep();
    await pressMain();
    await bothTriesFail();

    const title = t("location.failure.times.title", { city: RIYADH.city });
    expect(screen.getByText(title)).toBeOnTheScreen();
  });

  it("names the city the read found, not the one whose times stay stored", async () => {
    storeRiyadhTimes();
    mockFix.mockImplementation(async () => {
      writeOverJeddah({
        localizedLocation: RIYADH,
        lastKnownCoords: { latitude: 24.7, longitude: 46.7 },
      });
    });
    mockLoad.mockRejectedValue(new Error("offline"));
    await openStep();
    await pressMain();
    await bothTriesFail();

    const title = t("location.failure.times.title", { city: RIYADH.city });
    expect(screen.getByText(title)).toBeOnTheScreen();
  });

  it("ends a search that never answers", async () => {
    mockFix.mockReturnValue(never());
    await openStep();
    await pressMain();
    await pass(FETCH_ATTEMPT_TIMEOUT_MS * 2 + FETCH_RETRY_MS);

    expect(screen.getByText(t("onboarding.fetch.errorTitle"))).toBeOnTheScreen();
  });

  it("does not blame an earlier read's failure for a search with no answer", async () => {
    storeFailure(LOCATION_FAILURE.SERVICES_OFF);
    mockFix.mockReturnValue(never());
    await openStep();
    await pressMain();
    await pass(FETCH_ATTEMPT_TIMEOUT_MS * 2 + FETCH_RETRY_MS);

    expect(screen.getByText(t("location.failure.notFound.title"))).toBeOnTheScreen();
    expect(screen.queryByText(t("location.failure.servicesOff.title"))).toBeNull();
  });

  it("does not take times for the default place as found", async () => {
    mockLoad.mockImplementation(async () => {
      usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY, usingDefaultLocation: true });
      return true;
    });
    await openStep();
    await pressMain();
    await bothTriesFail();

    expect(screen.getByText(t("onboarding.fetch.errorTitle"))).toBeOnTheScreen();
  });

  it("does not say the phone will ask, on a retry after a yes", async () => {
    await openFailed();
    mockFix.mockReturnValue(never());
    await user.press(screen.getByRole("button", { name: t("common.retry") }));
    await settle();

    expectMain(FINDING());
    expect(screen.queryByText(t("onboarding.city.why"))).toBeNull();
  });

  it("tries again on the same screen", async () => {
    await openFailed();
    riyadhIsFound();
    await user.press(screen.getByRole("button", { name: t("common.retry") }));
    await settle();

    expectMovedOn();
  });

  it("opens coordinate entry, whose save moves on", async () => {
    await openFailed();
    await user.press(
      screen.getByRole("button", { name: new RegExp(t("location.picker.enterCoordinates")) })
    );
    expect(screen.getByText(t("location.coordinates.title"))).toBeOnTheScreen();
    await act(async () => coordinatesStub.save?.());

    expectMovedOn();
  });

  it("goes back to the two ways in, not out of the step", async () => {
    await openFailed();
    await press(ONBOARDING_PART.BACK);

    expectOnCity();
    expectMain(t("onboarding.city.find"));
  });

  it("puts the chosen city back when Back leaves a failed replacement", async () => {
    mockAdopt.mockImplementation(async () => {
      jeddahReplaces();
    });
    mockLoad.mockRejectedValue(new Error("offline"));
    await findInPlaceOfRiyadh();
    await bothTriesFail();
    expect(screen.getByText(t("onboarding.fetch.errorTitle"))).toBeOnTheScreen();
    await press(ONBOARDING_PART.BACK);

    expect(useLocationStore.getState()).toMatchObject({
      locationMode: LocationMode.MANUAL,
      manualLocation: PLACE,
      previousPlace: null,
    });
    expectMain(t("onboarding.continue"));
  });

  it("moves reader focus to what failed", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    readFails(LOCATION_FAILURE.TIMEOUT);
    await openStep();
    await pressMain();
    focus.mockClear();
    await bothTriesFail();
    const failed = heading(t("onboarding.fetch.errorTitle"));
    await layOut(failed);

    expect(focus).toHaveBeenCalledTimes(1);
  });
});

describe("choosing from the list", () => {
  it("moves on with the picked city and never asks for location", async () => {
    await openStep();
    await pressChoose();
    expect(pickerTitle()).toBeOnTheScreen();
    await act(async () => pickerStub.pick?.());

    expect(updateStub.applyManualLocation).toHaveBeenCalledWith(PLACE);
    expectMovedOn();
    expect(requestLocationPermission).not.toHaveBeenCalled();
  });

  it("goes back to the view it opened over, with its button", async () => {
    await openStep();
    await pressChoose();
    expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
    await press(ONBOARDING_PART.BACK);

    expect(question()).toBeOnTheScreen();
    expectMain(t("onboarding.city.find"));
  });

  it("is not left by a search that lands behind it", async () => {
    const fix = later();
    mockFix.mockImplementation(() => fix.promise);
    await openStep();
    await pressMain();
    await pressChoose();
    await act(async () => storeRiyadhTimes());
    fix.release();
    await settle();

    expectOnCity();
    expect(pickerTitle()).toBeOnTheScreen();
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockFix.mock.calls[0][0]?.()).toBe(false);
  });

  it("takes the search up again when it is closed with no pick", async () => {
    mockFix.mockReturnValue(never());
    await openStep();
    await pressMain();
    await pressChoose();
    await press(ONBOARDING_PART.BACK);

    expectMain(FINDING());
    expect(mockFix).toHaveBeenCalledTimes(2);
    expect(requestLocationPermission).toHaveBeenCalledTimes(1);
  });

  it("drops a city whose times failed, so the phone can be used instead", async () => {
    updateStub.applyManualLocation.mockImplementation(async () => {
      chooseRiyadhByHand();
      return false;
    });
    await openStep();
    await pressChoose();
    await act(async () => pickerStub.pick?.());
    expectOnCity();
    await press(ONBOARDING_PART.BACK);

    expect(useLocationStore.getState().locationMode).toBe(LocationMode.DEVICE);
  });

  it("puts back the city whose times are stored when a picked city's times fail", async () => {
    storeRiyadhTimes();
    updateStub.applyManualLocation.mockImplementation(async () => {
      writeOverJeddah({});
      chooseRiyadhByHand();
      return false;
    });
    await openStep();
    await pressChoose();
    await act(async () => pickerStub.pick?.());
    await press(ONBOARDING_PART.BACK);

    const location = useLocationStore.getState();
    expect(location.locationMode).toBe(LocationMode.DEVICE);
    expect(location.localizedLocation).toEqual(JEDDAH);
    expect(location.previousPlace).toBeNull();
  });

  describe("when a picked city's failed times split the stored days", () => {
    const pickSplits = async () => {
      storeRiyadhTimes();
      updateStub.applyManualLocation.mockImplementation(async () => {
        writeOverJeddah({});
        chooseRiyadhByHand();
        usePrayerTimesStore.setState({ timesSplit: true });
        return false;
      });
      await openStep();
      await pressChoose();
      await act(async () => pickerStub.pick?.());
    };
    const repairLands = async () => {
      usePrayerTimesStore.setState({ timesSplit: false });
      return true;
    };

    it("holds Continue until the city put back has its days again", async () => {
      const repair = later();
      mockLoad.mockImplementation(async () => {
        await repair.promise;
        return repairLands();
      });
      await pickSplits();
      await press(ONBOARDING_PART.BACK);
      expect(main()).toBeDisabled();

      repair.release();
      await settle();

      expect(main()).toBeEnabled();
      expectMain(t("onboarding.continue"));
    });

    it("offers the reload again when it fails, and moves on with no search", async () => {
      mockLoad.mockRejectedValueOnce(new Error("offline"));
      await pickSplits();
      await press(ONBOARDING_PART.BACK);
      const title = t("location.failure.times.title", { city: JEDDAH.city });
      expect(screen.getByText(title)).toBeOnTheScreen();

      mockLoad.mockImplementation(repairLands);
      await user.press(screen.getByRole("button", { name: t("common.retry") }));
      await settle();

      expectMain(t("onboarding.continue"));
      expect(mockFix).not.toHaveBeenCalled();
      expect(mockAdopt).not.toHaveBeenCalled();
    });
  });

  it("keeps a good city when the list is opened and closed", async () => {
    await openStep();
    await act(async () => {
      chooseRiyadhByHand();
      storeRiyadhTimes();
    });
    await pressChoose();
    await press(ONBOARDING_PART.BACK);

    expect(useLocationStore.getState().manualLocation).toEqual(PLACE);
    expectMain(t("onboarding.continue"));
  });
});

describe("leaving mid-search", () => {
  it("is not pulled on by a search that lands after Back", async () => {
    const fix = later();
    mockFix.mockImplementation(() => fix.promise);
    await openStep();
    await pressMain();
    await press(ONBOARDING_PART.BACK);
    fix.release();
    await settle();

    expect(count()).not.toBe(place(2));
    expect(mockLoad).not.toHaveBeenCalled();
  });
});

// The store's own read runs here, so what a late fix does is the real answer.
describe("leaving while the phone is read over a chosen city", () => {
  const LEAVES = [
    ["Back", () => press(ONBOARDING_PART.BACK)],
    ["Skip", () => press(ONBOARDING_PART.SKIP)],
    ["opening the list", () => pressChoose()],
    ["the flow closing", (view: Awaited<ReturnType<typeof openStep>>) => view.unmount()],
  ] as const;

  it.each(LEAVES)("keeps the city after %s, whenever the fix lands", async (_, leave) => {
    const fix = later<Awaited<ReturnType<typeof readLocation>>>();
    jest.mocked(readLocation).mockReturnValue(fix.promise);
    useLocationStore.setState({
      adoptDeviceLocation: useLocationStore.getInitialState().adoptDeviceLocation,
    });
    const view = await findInPlaceOfRiyadh();
    const before = useLocationStore.getState();
    expect(readLocation).toHaveBeenCalledTimes(1);
    await leave(view);
    fix.release({ location: fixAt(21.4858, 39.1925), source: FIX_SOURCE.FRESH });
    await settle();

    const after = useLocationStore.getState();
    expect(after.locationMode).toBe(LocationMode.MANUAL);
    expect(after.manualLocation).toEqual(PLACE);
    expect(after.placeRevision).toBe(before.placeRevision);
    expect(mockLoad).not.toHaveBeenCalled();
  });

  it("still loads the times of a place already taken before leaving", async () => {
    const rest = later();
    mockAdopt.mockImplementation(async () => {
      useLocationStore.setState({ locationMode: LocationMode.DEVICE, manualLocation: null });
      await rest.promise;
    });
    await findInPlaceOfRiyadh();
    await press(ONBOARDING_PART.BACK);
    expect(mockLoad).not.toHaveBeenCalled();
    rest.release();
    await settle();

    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(count()).not.toBe(place(2));
  });
});

describe("every view", () => {
  const asks = "onboarding.location.question";
  const VIEWS = [
    ["first", asks, async () => openStep()],
    [
      "finding",
      asks,
      async () => {
        mockFix.mockReturnValue(never());
        await openStep();
        await pressMain();
      },
    ],
    [
      "denied",
      asks,
      async () => {
        phoneSays(false, false);
        await openStep();
      },
    ],
    [
      "failed",
      "onboarding.fetch.errorTitle",
      async () => {
        readFails(LOCATION_FAILURE.TIMEOUT);
        await openStep();
        await pressMain();
        await bothTriesFail();
      },
    ],
    [
      "found",
      asks,
      async () => {
        chooseRiyadhByHand();
        storeRiyadhTimes();
        await openStep();
      },
    ],
  ] as const;
  it.each(VIEWS)(
    "%s: every control has a role, a name and a 44pt target",
    async (_, title, open) => {
      await open();

      expect(controlProblems()).toEqual([]);
      expect(heading(t(title))).toBeOnTheScreen();
    }
  );

  it("speaks Arabic when the phone said no", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    phoneSays(false, false);
    await openStep({ isRTL: true });

    expect(screen.getByText(t("onboarding.city.denied", { lng: AppLocale.AR }))).toBeOnTheScreen();
    expectMain(t("onboarding.location.city", { lng: AppLocale.AR }));
  });

  it("speaks Arabic when the search failed", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    await openFailed(LOCATION_FAILURE.TIMEOUT, true);

    const ar = { lng: AppLocale.AR };
    expect(screen.getByText(t("location.failure.notFound.title", ar))).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: t("common.retry", ar) })).toBeOnTheScreen();
  });

  // Large text makes the words scroll; the two ways in must not go with them.
  it("keeps both buttons out of the part that scrolls at the largest text size", async () => {
    const sizeOf = () =>
      StyleSheet.flatten(screen.getByText(t("onboarding.location.question")).props.style).fontSize;
    const { unmount } = await openStep();
    const usual = sizeOf();
    await unmount();
    usePreferencesStore.setState({ textSize: TextSize.MAX });
    await openStep();
    expect(sizeOf()).toBeGreaterThan(usual);
    const isScroll = (node: { type: unknown }) => node.type === "RCTScrollView";
    const inScroll = (element: ReturnType<typeof main> | null): boolean =>
      element !== null && (isScroll(element) || inScroll(element.parent));

    expect(inScroll(screen.getByText(t("onboarding.city.why")))).toBe(true);
    expect(inScroll(screen.getByTestId(ONBOARDING_PART.CHOOSE_CITY))).toBe(false);
    expect(inScroll(main())).toBe(false);
  });

  it("offers the list from the failure too", async () => {
    await openFailed();
    const row = screen.getByTestId(E2E_ID.LOCATION_CHOOSE_CITY);
    expect(within(row).getByText(t("onboarding.location.chooseCity"))).toBeOnTheScreen();
    await user.press(row);

    expect(pickerTitle()).toBeOnTheScreen();
  });
});

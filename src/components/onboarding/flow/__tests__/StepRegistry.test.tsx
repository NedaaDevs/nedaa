// Every step the registry draws: its heading with the count, and its controls.
import type { ViewProps } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

import { countedPlace, walkFor } from "@/components/onboarding/column";
import { STEP_COMPONENT } from "@/components/onboarding/flow/steps";
import type { StepProps } from "@/components/onboarding/flow/types";
import { SkyBackground } from "@/components/ui/sky-background";
import { ALARM_PERMISSION } from "@/constants/Alarm";
import {
  ONBOARDING_PART,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import i18n from "@/localization/i18n";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { controlProblems } from "@/test-helpers/controls";
import { stepProps } from "@/test-helpers/onboardingStepProps";
import { RIYADH_DAY } from "@/test-helpers/prayerDay";
import { never } from "@/test-helpers/promises";
import { renderWithTheme } from "@/test-helpers/theme";
import type { AlarmPermission } from "@/utils/alarmPermissions";
import { requestLocationPermission } from "@/utils/location";

// The reader page asks for the page data's size; nothing is published here.
jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: { readText: () => null } }));
jest.mock("@/services/quran-engine/engineManifest", () => ({ getEngineSource: async () => null }));
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => false }));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("expo-widget", () => ({ reloadPrayerWidgets: jest.fn() }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/hooks/useAppVisibility", () => ({
  useAppVisibility: () => ({ isActive: true, becameActiveAt: 0 }),
}));
jest.mock("@/services/databases", () => ({ initDatabases: () => Promise.resolve() }));
jest.mock("@/utils/measureInWindow", () => ({ measureInWindow: () => Promise.resolve(null) }));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/utils/location", () => ({
  ...jest.requireActual("@/utils/location"),
  requestLocationPermission: jest.fn(),
}));
jest.mock("@/utils/alarmScheduler", () => ({
  ...jest.requireActual("@/utils/alarmScheduler"),
  rescheduleAllAlarms: jest.fn(() => Promise.resolve()),
}));

/** The alarm items the device reports; a test sets them before it asks. */
let mockAlarmItems: AlarmPermission[] = [];
jest.mock("@/utils/alarmPermissions", () => ({
  ...jest.requireActual("@/utils/alarmPermissions"),
  readAlarmPermissions: () => Promise.resolve(mockAlarmItems),
  requestAlarmPermission: () => Promise.resolve(),
}));
// A system screen stays open until the step leaves.
jest.mock("@/utils/appForeground", () => ({
  nextForeground: (_graceMs: number, signal?: AbortSignal) =>
    new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve())),
}));
// The real city list and coordinate entry: one found city, no update running.
const mockCity = {
  gid: 1,
  name: "Riyadh",
  names: { ar: null, ur: null, ms: null },
  latitude: 24.7,
  longitude: 46.7,
  countryCode: "SA",
  country: { name: "Saudi Arabia", names: { ar: null, ur: null, ms: null } },
  region: null,
  population: 1,
  timezone: "Asia/Riyadh",
};
jest.mock("@/hooks/useCitySearch", () => ({
  useCitySearch: () => ({
    query: "Riyadh",
    setQuery: () => {},
    results: [mockCity],
    status: jest.requireActual("@/constants/Cities").CITY_SEARCH_STATUS.DONE,
    retry: () => {},
    offersFullPack: false,
  }),
}));
jest.mock("@/hooks/useLocationUpdate", () => ({
  useLocationUpdate: () => ({
    run: null,
    applyManualLocation: () => new Promise<boolean>(() => {}),
    retry: () => {},
  }),
}));
jest.mock("@/services/cities-db", () => ({
  CitiesDB: { findNearestCity: () => new Promise(() => {}) },
  isFullPackInstalled: () => false,
  invalidateCitiesDb: () => {},
}));

const t = i18n.t.bind(i18n);
const PROGRESS = "2 of 7";
/** The place a title that names one is read with. */
const CITY = { city: "Riyadh" };
/** Each step's own title; a Record, so a step left out fails the build. */
const TITLE_KEY: Record<OnboardingStepId, string> = {
  [S.WELCOME]: "onboarding.welcome.title",
  [S.LANGUAGE]: "onboarding.language.title",
  [S.CITY]: "onboarding.location.question",
  [S.TIMES]: "onboarding.times.title",
  [S.ALERTS]: "onboarding.notifications.question",
  [S.ALARMS]: "onboarding.alarms.title",
  [S.WHATS_NEW]: "onboarding.upgrade.title",
  [S.READER]: "onboarding.reader.title",
};
/** Every step id; the registry is a Record, so each has a component. */
const ALL_STEPS = Object.values(S);

const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const flush = () => act(() => jest.advanceTimersByTimeAsync(0));
const renderStep = async (id: OnboardingStepId) => {
  // The flow hands a count only to a step the column counts.
  const counted = countedPlace(walkFor(ONBOARDING_PATH.FIRST_RUN), [id], new Set(), id) !== null;
  const props = stepProps({ progress: counted ? PROGRESS : "" });
  const Step = STEP_COMPONENT[id];
  // The flow draws every step on its sky.
  await renderWithTheme(
    <SkyBackground>
      <Step {...props} />
    </SkyBackground>
  );
  await flush();
  return props;
};
/** The heading view is the header that speaks the title with the count. */
const expectHeading = (props: StepProps, titleKey: string) => {
  const name = props.progress
    ? t("a11y.join", { first: t(titleKey, CITY), second: props.progress })
    : t(titleKey, CITY);
  expect(screen.getByRole("header", { name })).toBeOnTheScreen();
  // The flow focuses this view, so it is the header itself, not a wrapper.
  const view = props.headingRef.current as unknown as { props: ViewProps } | null;
  expect(view?.props.accessibilityRole).toBe("header");
  expect([undefined, name]).toContain(view?.props.accessibilityLabel);
  // Arrival focus waits for this view's layout, so it reports its own.
  expect(view?.props.onLayout).toBe(props.onHeadingLayout);
};
/** Every alarm item the device has, granted or not; set in the app. */
const alarmItems = (granted: boolean, canRequestInApp: boolean): AlarmPermission[] =>
  [ALARM_PERMISSION.NOTIFICATIONS, ALARM_PERMISSION.EXACT_ALARM].map((id) => ({
    id,
    granted,
    canRequestInApp,
  }));

beforeEach(async () => {
  jest.useFakeTimers();
  await act(() => i18n.changeLanguage(AppLocale.EN));
  mockAlarmItems = alarmItems(false, false);
  jest.mocked(requestLocationPermission).mockResolvedValue({ granted: false });
  useAppStore.setState({ locale: AppLocale.EN });
  useAlarmSettingsStore.setState(useAlarmSettingsStore.getInitialState());
  useLocationStore.setState({
    locationMode: LocationMode.MANUAL,
    localizedLocation: { ...CITY, country: "Saudi Arabia" },
    initializeLocation: () => Promise.resolve(),
  });
  usePrayerTimesStore.setState({
    todayTimings: RIYADH_DAY,
    usingDefaultLocation: false,
    loadPrayerTimes: () => never(),
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe.each(ALL_STEPS)("the %s step", (id) => {
  it("speaks its title with the count from its heading view", async () => {
    const props = await renderStep(id);

    expectHeading(props, TITLE_KEY[id]);
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderStep(id);

    expect(controlProblems()).toEqual([]);
  });
});

/** The views a step reaches from its first: the way there, and the heading. */
const VIEWS: [string, OnboardingStepId, (props: StepProps) => Promise<void>, string][] = [
  [
    "the city step's picker",
    S.CITY,
    async () => {
      await user.press(screen.getByTestId(ONBOARDING_PART.CHOOSE_CITY));
    },
    "location.picker.title",
  ],
  [
    "the city step's coordinates",
    S.CITY,
    async () => {
      await user.press(screen.getByTestId(ONBOARDING_PART.CHOOSE_CITY));
      await user.press(screen.getByRole("button", { name: t("location.picker.enterCoordinates") }));
    },
    "location.coordinates.title",
  ],
];

describe.each(VIEWS)("%s", (_, id, open, titleKey) => {
  it("speaks its own title with the count, and every control is reachable", async () => {
    const props = await renderStep(id);

    await open(props);

    expectHeading(props, titleKey);
    expect(controlProblems()).toEqual([]);
  });
});

/** The real controls the city list and coordinate entry draw, by heading. */
const PICKER_CONTROLS: Record<string, () => RegExp[]> = {
  "location.picker.title": () => [
    new RegExp(mockCity.name),
    new RegExp(`^${t("location.picker.enterCoordinates")}$`),
  ],
  "location.coordinates.title": () => [new RegExp(`^${t("a11y.location.coordinates.save")}$`)],
};
/** Whether a view sits inside a scroll view. */
const scrolls = (element: { type: unknown; parent: unknown } | null): boolean =>
  element !== null &&
  (element.type === "RCTScrollView" ||
    scrolls(element.parent as { type: unknown; parent: unknown } | null));

// The control check above runs over these, so they must be drawn.
describe.each(VIEWS.filter(([, , , titleKey]) => titleKey in PICKER_CONTROLS))(
  "%s",
  (_, id, open, titleKey) => {
    it("draws the real list or entry controls", async () => {
      const props = await renderStep(id);

      await open(props);

      for (const name of PICKER_CONTROLS[titleKey]()) {
        expect(screen.getByRole("button", { name })).toBeOnTheScreen();
      }
    });
  }
);

// Coordinate entry grows with the text size, so Save must stay reachable.
it("draws coordinate entry inside a scroll view", async () => {
  const [, id, open] = VIEWS.find(([, , , titleKey]) => titleKey === "location.coordinates.title")!;
  const props = await renderStep(id);
  await open(props);

  const save = screen.getByRole("button", { name: t("a11y.location.coordinates.save") });
  expect(scrolls(save as unknown as { type: unknown; parent: unknown })).toBe(true);
});

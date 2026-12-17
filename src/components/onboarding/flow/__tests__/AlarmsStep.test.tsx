// The four-step first run's last step: two alarms, set by the real scheduler.
import { AccessibilityInfo } from "react-native";
import { withTiming } from "react-native-reanimated";
import { act, screen, userEvent } from "@testing-library/react-native";
import * as ExpoAlarm from "expo-alarm";

import { STEP_COMPONENT } from "@/components/onboarding/flow/steps";
import {
  ALARM_PERMISSION,
  ALARM_PERMISSION_KIND,
  ALARM_PERMISSION_KINDS,
  ALARM_PERMISSION_TITLE_KEY,
  ALARM_TYPE,
  type AlarmPermissionId,
} from "@/constants/Alarm";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { DURATION_MS } from "@/constants/Motion";
import { NATIVE_READ_TIMEOUT_MS, ONBOARDING_PART, ONBOARDING_STEP } from "@/constants/Onboarding";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { ScheduledAlarmType } from "@/enums/alarm";
import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { controlProblems } from "@/test-helpers/controls";
import { clearHaptics, HAPTIC } from "@/test-helpers/hapticMock";
import { lastPrimary, primaryHidden, stepProps } from "@/test-helpers/onboardingStepProps";
import { RIYADH_COORDS, RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { later, never } from "@/test-helpers/promises";
import { renderWithTheme } from "@/test-helpers/theme";
import type { AlarmType } from "@/types/alarm";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import type { AlarmPermission } from "@/utils/alarmPermissions";
import { alarmLog } from "@/utils/alarmReport";
import { AppLogger } from "@/utils/appLogger";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
let mockReduced = true;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("expo-widget", () => ({ reloadPrayerWidgets: jest.fn() }));
jest.mock("@/services/databases", () => ({ initDatabases: () => Promise.resolve() }));
jest.mock("@/services/cities-db", () => ({
  CitiesDB: { findNearestCity: () => new Promise(() => {}) },
  isFullPackInstalled: () => false,
  invalidateCitiesDb: () => {},
}));
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  setAlarmSettings: jest.fn(() => Promise.resolve(true)),
}));

/** The phone under test: its items in order, the granted, the in-app. */
const mockPhone = {
  ids: [] as AlarmPermissionId[],
  granted: new Set<AlarmPermissionId>(),
  inApp: new Set<AlarmPermissionId>(),
};
const mockRead = jest.fn(async (): Promise<AlarmPermission[]> =>
  mockPhone.ids.map((id) => ({
    id,
    granted: mockPhone.granted.has(id),
    canRequestInApp: mockPhone.inApp.has(id),
  }))
);
const mockRequest = jest.fn(async (_permission: AlarmPermission) => {});
const mockReturns: (() => void)[] = [];
let mockActiveAt = 0;
jest.mock("@/utils/alarmPermissions", () => ({
  ...jest.requireActual("@/utils/alarmPermissions"),
  readAlarmPermissions: () => mockRead(),
  requestAlarmPermission: (permission: AlarmPermission) => mockRequest(permission),
}));
// A system screen stays open until the test returns, or the step leaves.
jest.mock("@/utils/appForeground", () => ({
  nextForeground: (_graceMs: number, signal?: AbortSignal) =>
    new Promise<void>((resolve) => {
      mockReturns.push(resolve);
      signal?.addEventListener("abort", () => resolve());
    }),
}));
jest.mock("@/hooks/useAppVisibility", () => ({
  useAppVisibility: () => ({ isActive: true, becameActiveAt: mockActiveAt }),
}));

const {
  ALARMKIT: K,
  LIVE_ACTIVITIES: L,
  NOTIFICATIONS: N,
  EXACT_ALARM: E,
  FULL_SCREEN: F,
  OVERLAY: O,
  BATTERY: B,
} = ALARM_PERMISSION;
const ANDROID = [N, E, F, O, B];
const IOS = [K, L];
const { FAJR, FRIDAY } = ALARM_TYPE;
const DAY_MS = 24 * 60 * 60 * 1000;
const AlarmsStep = STEP_COMPONENT[ONBOARDING_STEP.ALARMS];
const t = i18n.t.bind(i18n);

const phone = (
  ids: AlarmPermissionId[],
  granted: AlarmPermissionId[] = [],
  inApp: AlarmPermissionId[] = []
) => {
  mockPhone.ids = ids;
  mockPhone.granted = new Set(granted);
  mockPhone.inApp = new Set(inApp);
};

/** The test day moved `days` on; the test day is a Tuesday. */
const dayAfter = (days: number): DayPrayerTimes => {
  const move = (time: string) => new Date(Date.parse(time) + days * DAY_MS).toISOString();
  const { timings } = RIYADH_DAY;
  return {
    ...RIYADH_DAY,
    date: RIYADH_DAY.date + days,
    timings: {
      fajr: move(timings.fajr),
      dhuhr: move(timings.dhuhr),
      asr: move(timings.asr),
      maghrib: move(timings.maghrib),
      isha: move(timings.isha),
    },
  };
};
const DAYS = [0, 1, 2, 3, 4].map(dayAfter);

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const renderStep = async () => {
  const props = stepProps({ progress: "4 of 4" });
  const view = await renderWithTheme(<AlarmsStep {...props} />);
  await flush();
  return { props, view };
};
type Props = Awaited<ReturnType<typeof renderStep>>["props"];
const finish = async ({ setPrimary }: Props) => {
  await act(async () => lastPrimary(setPrimary)?.onPress());
  await flush();
};
const NAME: Record<AlarmType, string> = {
  [FAJR]: "onboarding.alarm.fajr.title",
  [FRIDAY]: "onboarding.alarm.friday.title",
};
const toggle = (type: AlarmType) =>
  screen.getByRole("switch", { name: new RegExp(`^${t(NAME[type])}`) });
const press = async (type: AlarmType) => {
  await userEvent.press(toggle(type));
  await flush();
};
/** Comes back from a system screen, with these items granted there. */
const comeBack = async (grants: AlarmPermissionId[] = []) => {
  grants.forEach((id) => mockPhone.granted.add(id));
  await act(async () => mockReturns.shift()?.());
  await flush();
};
const requested = () => mockRequest.mock.calls.map(([{ id }]) => id);
const isOn = (type: AlarmType) => useAlarmSettingsStore.getState()[type].enabled;
const titleOf = (id: AlarmPermissionId) => t(ALARM_PERMISSION_TITLE_KEY[id]);
const notOn = (id: AlarmPermissionId) => t("onboarding.alarm.notOn", { item: titleOf(id) });
const join = (...parts: string[]) =>
  parts.reduce((first, second) => t("a11y.join", { first, second }));
const note = (id: AlarmPermissionId, granted: boolean) => {
  if (granted) return t(`onboarding.alarm.note.${id}.done`);
  return ALARM_PERMISSION_KINDS[id] === ALARM_PERMISSION_KIND.NEEDED
    ? t(`onboarding.alarm.note.${id}.needed`)
    : t(`onboarding.alarm.note.${id}.recommended`);
};
const row = (id: AlarmPermissionId, granted: boolean) =>
  screen.getByLabelText(join(titleOf(id), note(id, granted)));
const tick = (id: AlarmPermissionId) => screen.getByTestId(`${ONBOARDING_PART.ALARM_TICK}-${id}`);
const LATER = "onboarding.alarms.later";
const STILL_ON = "onboarding.alarms.stillOn";
const ASK = "onboarding.alarms.ask";
/** Everything said aloud after a change, oldest first. */
const listen = () => {
  const say = jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions");
  say.mockImplementation(() => {}).mockClear();
  return () => say.mock.calls.map(([message]) => message);
};

const mockSchedule = jest.fn(async (_alarm: { alarmType: ScheduledAlarmType }) => true);
const mockCancel = jest.fn(async (_type: ScheduledAlarmType) => true);
const scheduled = () => new Set(mockSchedule.mock.calls.map(([{ alarmType }]) => alarmType));

const atVerifiedPlace = () => {
  useLocationStore.setState({
    locationMode: LocationMode.DEVICE,
    localizedLocation: { city: "Riyadh", country: "Saudi Arabia" },
    lastKnownCoords: RIYADH_COORDS,
  });
  usePrayerTimesStore.setState({
    usingDefaultLocation: false,
    todayTimings: DAYS[0],
    tomorrowTimings: DAYS[1],
    twoWeeksTimings: DAYS,
  });
};

beforeEach(async () => {
  jest.useFakeTimers({ now: Date.parse(riyadhAt("01:00")), advanceTimers: true });
  await act(() => i18n.changeLanguage(AppLocale.EN));
  useAppStore.setState({ locale: AppLocale.EN });
  useAlarmSettingsStore.setState(useAlarmSettingsStore.getInitialState());
  useAlarmStore.setState({
    scheduledAlarms: {},
    scheduleAlarm: mockSchedule,
    cancelAlarmsByType: mockCancel,
  });
  usePreferencesStore.setState({ use24HourTime: true });
  atVerifiedPlace();
  mockSchedule.mockReset().mockResolvedValue(true);
  mockCancel.mockReset().mockResolvedValue(true);
  mockRequest.mockReset().mockResolvedValue(undefined);
  mockRead.mockClear();
  mockReturns.length = 0;
  mockActiveAt = 0;
  mockReduced = true;
  jest.mocked(withTiming).mockClear();
  phone(IOS, IOS);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("on arrival", () => {
  it("offers both alarms off and asks the phone nothing", async () => {
    phone(ANDROID);
    await renderStep();

    expect(toggle(FAJR)).not.toBeChecked();
    expect(toggle(FRIDAY)).not.toBeChecked();
    expect(mockRequest).not.toHaveBeenCalled();
    expect(controlProblems()).toEqual([]);
  });

  it("finishes with both off, from a button that is there at once", async () => {
    const { props } = await renderStep();

    expect(primaryHidden(props.setPrimaryHidden)).toBe(false);
    const primary = lastPrimary(props.setPrimary);
    expect(primary?.label).toBe(t("onboarding.alarms.finish"));
    primary?.onPress();

    expect(props.onNext).toHaveBeenCalledTimes(1);
    expect(isOn(FAJR) || isOn(FRIDAY)).toBe(false);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it("says when each rings, from the city's times", async () => {
    await renderStep();

    expect(screen.getByText(t("onboarding.alarms.body", { city: "Riyadh" }))).toBeOnTheScreen();
    const rings = new Date(RIYADH_DAY.timings.fajr);
    const clock = `${String(rings.getHours()).padStart(2, "0")}:${String(rings.getMinutes()).padStart(2, "0")}`;
    expect(screen.getByText(t("onboarding.alarms.fajrTime", { time: clock }))).toBeOnTheScreen();
    const { minutesBefore } = useAlarmSettingsStore.getState().friday.timing;
    expect(minutesBefore).toBeGreaterThan(0);
    const friday = t("onboarding.alarms.fridayTime", { count: minutesBefore });
    expect(toggle(FRIDAY)).toHaveAccessibleName(`${t(NAME[FRIDAY])}, ${friday}`);
  });

  it("says the phone will ask only while a chosen alarm needs it", async () => {
    phone(IOS, [], [K]);
    await renderStep();
    expect(screen.queryByText(t(ASK))).toBeNull();

    await press(FRIDAY);
    expect(screen.getByText(t(ASK))).toBeOnTheScreen();
    await press(FRIDAY);
    expect(screen.queryByText(t(ASK))).toBeNull();
  });

  it("does not say the phone will ask when it allows all already", async () => {
    await renderStep();
    await press(FAJR);
    expect(screen.queryByText(t(ASK))).toBeNull();
  });

  it("does not say the phone will ask for an alarm that is on already", async () => {
    phone(IOS, [], [K]);
    useAlarmSettingsStore.getState().setEnabled(FAJR, true);
    await renderStep();
    await press(FAJR);
    expect(screen.queryByText(t(ASK))).toBeNull();
    await press(FAJR);
    expect(toggle(FAJR)).toBeChecked();
    expect(screen.queryByText(t(ASK))).toBeNull();
  });

  it("shows an alarm already on as on", async () => {
    useAlarmSettingsStore.getState().setEnabled(FAJR, true);
    await renderStep();

    expect(toggle(FAJR)).toBeChecked();
    expect(toggle(FRIDAY)).not.toBeChecked();
  });
});

describe("a switch", () => {
  it("only records the choice: nothing is asked, stored or scheduled", async () => {
    phone(ANDROID);
    const { props } = await renderStep();
    await press(FAJR);
    await press(FRIDAY);

    expect(toggle(FAJR)).toBeChecked();
    expect(toggle(FRIDAY)).toBeChecked();
    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(isOn(FAJR) || isOn(FRIDAY)).toBe(false);
    expect(props.onNext).not.toHaveBeenCalled();
  });

  it("turned on and off again leaves Finish nothing to do", async () => {
    phone(ANDROID);
    const { props } = await renderStep();
    await press(FAJR);
    await press(FAJR);
    await finish(props);

    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });
});

describe("Finish", () => {
  it.each([
    [FAJR, ScheduledAlarmType.FAJR, FRIDAY],
    [FRIDAY, ScheduledAlarmType.JUMMAH, FAJR],
  ] as const)("schedules %s and only it, then moves on", async (type, scheduledType, other) => {
    const { props } = await renderStep();
    await press(type);
    await finish(props);

    expect(isOn(type)).toBe(true);
    expect(scheduled()).toEqual(new Set([scheduledType]));
    expect(ExpoAlarm.setAlarmSettings).toHaveBeenCalledWith(
      scheduledType,
      expect.objectContaining({ enabled: true })
    );
    expect(isOn(other)).toBe(false);
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("asks iPhone's two items in order, once for both alarms, then schedules both", async () => {
    phone(IOS, [], [K]);
    mockRequest.mockImplementation(async ({ id }) => {
      if (id === K) mockPhone.granted.add(K);
    });
    const { props } = await renderStep();
    await press(FAJR);
    await press(FRIDAY);

    await finish(props);
    expect(requested()).toEqual([K, L]);
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(props.onNext).not.toHaveBeenCalled();
    await comeBack([L]);

    expect(requested()).toEqual([K, L]);
    expect(scheduled()).toEqual(new Set([ScheduledAlarmType.FAJR, ScheduledAlarmType.JUMMAH]));
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("walks Android's missing items one at a time, with each one's state on screen", async () => {
    phone(ANDROID, [N]);
    const { props } = await renderStep();
    await press(FAJR);

    await finish(props);
    expect(requested()).toEqual([E]);
    expect(screen.getByText(t("onboarding.alarm.sequence"))).toBeOnTheScreen();
    expect(screen.getByText(t(`onboarding.alarm.note.${N}.done`))).toBeOnTheScreen();
    for (const grant of [E, F, O, B]) await comeBack([grant]);

    expect(requested()).toEqual([E, F, O, B]);
    expect(isOn(FAJR)).toBe(true);
    expect(screen.queryByText(t("onboarding.alarm.sequence"))).toBeNull();
  });

  it("leaves the alarm on and moves on when only a recommended item is refused", async () => {
    phone(ANDROID, [N, E, F, O]);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);
    expect(requested()).toEqual([B]);
    await comeBack();

    expect(isOn(FAJR)).toBe(true);
    expect(scheduled()).toEqual(new Set([ScheduledAlarmType.FAJR]));
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("does not ask a refused recommended item again on a second Finish", async () => {
    jest.spyOn(alarmLog, "e").mockImplementation(() => {});
    jest.spyOn(alarmLog, "w").mockImplementation(() => {});
    phone(ANDROID, [N, E, F, O]);
    mockSchedule.mockResolvedValueOnce(false);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);
    await comeBack();
    expect(isOn(FAJR)).toBe(false);
    mockSchedule.mockResolvedValue(true);

    await press(FAJR);
    await finish(props);
    expect(isOn(FAJR)).toBe(true);
    expect(requested()).toEqual([B]);
  });

  it("holds the bar and both switches while the phone asks", async () => {
    phone(IOS, [K]);
    const { props } = await renderStep();
    await press(FAJR);

    await finish(props);
    expect(jest.mocked(props.setBusy).mock.lastCall).toEqual([true]);
    expect(lastPrimary(props.setPrimary)?.busy).toBe(true);
    expect(toggle(FAJR)).toBeChecked();
    expect(toggle(FAJR)).toBeDisabled();
    expect(toggle(FRIDAY)).toBeDisabled();
    await finish(props);
    expect(requested()).toEqual([L]);
    await comeBack();

    expect(jest.mocked(props.setBusy).mock.lastCall).toEqual([false]);
    expect(lastPrimary(props.setPrimary)?.busy).toBe(false);
    expect(toggle(FRIDAY)).toBeEnabled();
  });

  it("leaves the permission rows to the walk while the phone asks", async () => {
    phone(ANDROID, [N]);
    const { props, view } = await renderStep();
    await press(FAJR);
    await finish(props);
    const reads = mockRead.mock.calls.length;
    mockActiveAt += 1;
    await view.rerender(<AlarmsStep {...props} />);
    await flush();

    expect(requested()).toEqual([E]);
    expect(mockRead).toHaveBeenCalledTimes(reads);
  });

  it("turns off an alarm that was on, and asks nothing", async () => {
    phone(ANDROID);
    useAlarmSettingsStore.getState().setEnabled(FAJR, true);
    const { props } = await renderStep();
    await press(FAJR);
    expect(mockCancel).not.toHaveBeenCalled();
    await finish(props);

    expect(isOn(FAJR)).toBe(false);
    expect(mockCancel).toHaveBeenCalledWith(ScheduledAlarmType.FAJR);
    expect(mockRequest).not.toHaveBeenCalled();
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("stays and says an alarm that could not be cancelled is still on", async () => {
    mockCancel.mockResolvedValue(false);
    useAlarmSettingsStore.getState().setEnabled(FAJR, true);
    const { props, view } = await renderStep();
    const said = listen();
    await press(FAJR);
    await finish(props);

    expect(toggle(FAJR)).toBeChecked();
    expect(props.onNext).not.toHaveBeenCalled();
    expect(t(STILL_ON)).toBe(
      "This alarm is still on. You can turn it off in Settings, under Alarms"
    );
    expect(screen.getByText(t(STILL_ON))).toBeOnTheScreen();
    expect(said()).toEqual([`${t(NAME[FAJR])}, ${t(STILL_ON)}`]);
    // "Turn alarms on later" is not about an alarm that is on.
    expect(screen.queryByText(t(LATER))).toBeNull();
    expect(controlProblems()).toEqual([]);

    // What the phone allows has no bearing on it.
    mockActiveAt += 1;
    await view.rerender(<AlarmsStep {...props} />);
    await flush();
    expect(screen.getByText(t(STILL_ON))).toBeOnTheScreen();
  });

  it("tells one alarm still on from the other left off", async () => {
    jest.spyOn(alarmLog, "e").mockImplementation(() => {});
    jest.spyOn(alarmLog, "w").mockImplementation(() => {});
    // Only Fajr has an alarm to cancel; Jumuah's failed enable armed nothing.
    mockCancel.mockImplementation(async (type) => type !== ScheduledAlarmType.FAJR);
    mockSchedule.mockResolvedValue(false);
    useAlarmSettingsStore.getState().setEnabled(FAJR, true);
    const { props } = await renderStep();
    const said = listen();
    await press(FAJR);
    await press(FRIDAY);
    await finish(props);

    const failed = t("onboarding.alarm.failed");
    expect(screen.getByText(t(STILL_ON))).toBeOnTheScreen();
    expect(screen.getByText(failed)).toBeOnTheScreen();
    expect(screen.getByText(t(LATER))).toBeOnTheScreen();
    expect(said()).toEqual([
      `${t(NAME[FAJR])}, ${t(STILL_ON)}. ${t(NAME[FRIDAY])}, ${failed}. ${t(LATER)}`,
    ]);
  });

  it("adds the second alarm with nothing asked when one already rings", async () => {
    phone(ANDROID, [N, E]);
    useAlarmSettingsStore.getState().setEnabled(FAJR, true);
    const { props } = await renderStep();
    await press(FRIDAY);
    await finish(props);

    expect(mockRequest).not.toHaveBeenCalled();
    expect(scheduled()).toEqual(new Set([ScheduledAlarmType.JUMMAH]));
  });

  it("leaves reader focus on the button", async () => {
    phone(IOS, [K]);
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focus.mockImplementation(() => {}).mockClear();
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);
    await comeBack();

    expect(focus).not.toHaveBeenCalled();
  });
});

describe("the permission rows", () => {
  const TICK = { duration: DURATION_MS.QUICK };
  /** Chooses Fajr and starts Finish: the rows show while the phone asks. */
  const ask = async () => {
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);
  };

  it("lists every item of the phone in order, the granted ones ticked from the start", async () => {
    phone(ANDROID, [N, E, O]);
    await ask();

    const ticks = screen.getAllByTestId(new RegExp(`^${ONBOARDING_PART.ALARM_TICK}-`));
    expect(ticks.map((view) => view.props.testID)).toEqual(
      ANDROID.map((id) => `${ONBOARDING_PART.ALARM_TICK}-${id}`)
    );
    expect(tick(N)).toHaveStyle({ backgroundColor: NEDAA_LIGHT.accentSoft.hex });
    expect(tick(F)).not.toHaveStyle({ backgroundColor: NEDAA_LIGHT.accentSoft.hex });
  });

  it("reads each row as its name and its note, so no state is visual only", async () => {
    phone(ANDROID, [N, E, O]);
    await ask();

    expect(row(E, true)).toBeOnTheScreen();
    expect(row(B, false)).toBeOnTheScreen();
    expect(note(B, false)).toContain(t("brand.name"));
  });

  it("reads a missing improvement as recommended, and a missing needed item as needed", async () => {
    phone(ANDROID, [E, O]);
    await ask();

    expect(
      screen.getByLabelText(join(titleOf(F), t("onboarding.alarm.note.fullScreen.recommended")))
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText(join(titleOf(N), t("onboarding.alarm.note.notifications.needed")))
    ).toBeOnTheScreen();
  });

  it("outlines the item being asked, past an improvement that stayed missing", async () => {
    phone(ANDROID, [N, E, O]);
    await ask();
    expect(row(F, false)).toHaveStyle({ borderTopWidth: 2 });
    expect(row(B, false)).toHaveStyle({ borderTopWidth: 1 });

    await comeBack();
    expect(row(F, false)).toHaveStyle({ borderTopWidth: 1 });
    expect(row(B, false)).toHaveStyle({ borderTopWidth: 2 });
  });

  it("taps once for each grant it sees", async () => {
    phone(ANDROID, [N, O]);
    await ask();
    clearHaptics();

    await comeBack([E]);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).toHaveBeenCalledTimes(1);
    await comeBack();
    await comeBack([B]);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).toHaveBeenCalledTimes(2);
  });

  it("draws a tick over 160ms on a grant", async () => {
    mockReduced = false;
    phone(ANDROID, [N, O, B]);
    await ask();
    expect(withTiming).not.toHaveBeenCalledWith(1, TICK);

    await comeBack([E]);
    expect(withTiming).toHaveBeenCalledWith(1, TICK);
  });

  it("shows a tick at once under Reduce Motion", async () => {
    phone(ANDROID, [N, O, B]);
    await ask();

    await comeBack([E]);
    expect(withTiming).not.toHaveBeenCalledWith(1, TICK);
  });
});

describe("reading the phone", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(AppLogger.create("alarm"), "w").mockImplementation(() => {});
  });

  it("reads an in-app prompt's answer at once", async () => {
    phone(ANDROID, [E, F, O, B], [N]);
    mockRequest.mockImplementation(async ({ id }) => {
      mockPhone.granted.add(id);
    });
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);

    expect(mockReturns).toHaveLength(0);
    expect(isOn(FAJR)).toBe(true);
  });

  // The grant is not seen, so the alarm stays off; a later read may drop the line.
  it("keeps the alarm off when the read after a system screen fails", async () => {
    phone(IOS, [K]);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);

    mockRead.mockRejectedValueOnce(new Error("alarm module down"));
    await comeBack([L]);

    expect(isOn(FAJR)).toBe(false);
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(props.onNext).not.toHaveBeenCalled();
    expect(jest.mocked(props.setBusy).mock.lastCall).toEqual([false]);
    expect(warn).toHaveBeenCalledWith("Onboarding", expect.stringContaining("alarm module down"));
  });

  // A stalled read is a no: the bar unlocks and the alarm stays off.
  it("ends a read that never answers after the time limit, with the alarm off", async () => {
    const { props } = await renderStep();
    await press(FAJR);
    mockRead.mockReturnValueOnce(never<AlarmPermission[]>());
    await act(async () => lastPrimary(props.setPrimary)?.onPress());
    // The clock also runs in real time here, so the check stays clear of the limit.
    await act(() => jest.advanceTimersByTimeAsync(NATIVE_READ_TIMEOUT_MS - 500));
    expect(jest.mocked(props.setBusy).mock.lastCall).toEqual([true]);

    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(jest.mocked(props.setBusy).mock.lastCall).toEqual([false]);
    expect(isOn(FAJR)).toBe(false);
    expect(screen.getByText(t("onboarding.alarm.failed"))).toBeOnTheScreen();
    expect(warn).toHaveBeenCalledWith(
      "Onboarding",
      expect.stringContaining(`no answer in ${NATIVE_READ_TIMEOUT_MS}ms`)
    );
  });

  it("reads an item again after its request fails", async () => {
    phone(ANDROID, [E], [N]);
    mockRequest.mockRejectedValueOnce(new Error("prompt failed"));
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);

    expect(requested()).toEqual([N]);
    expect(isOn(FAJR)).toBe(false);
    expect(screen.getByText(notOn(N))).toBeOnTheScreen();
    expect(warn).toHaveBeenCalledWith("Onboarding", expect.stringContaining("prompt failed"));
  });
});

describe("once the walk has ended", () => {
  it("Finish asks, schedules and moves nothing", async () => {
    phone(IOS, [], [K]);
    const { props, view } = await renderStep();
    await press(FAJR);
    await view.rerender(<AlarmsStep {...props} leaving />);
    await finish(props);

    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(props.onNext).not.toHaveBeenCalled();
  });

  it.each(["the walk fades out", "the step unmounts"] as const)(
    "asks and sets nothing more when %s while the phone asks",
    async (how) => {
      phone(ANDROID, [N]);
      const { props, view } = await renderStep();
      await press(FAJR);
      await finish(props);
      expect(requested()).toEqual([E]);
      mockPhone.granted.add(E);
      if (how === "the step unmounts") await view.unmount();
      else await view.rerender(<AlarmsStep {...props} leaving />);
      await flush();

      expect(requested()).toEqual([E]);
      expect(isOn(FAJR)).toBe(false);
      expect(mockSchedule).not.toHaveBeenCalled();
      expect(props.onNext).not.toHaveBeenCalled();
    }
  );

  it("starts no ask when it ends during the first read", async () => {
    phone(IOS, [], [K]);
    const { props, view } = await renderStep();
    await press(FAJR);
    const answer = later();
    mockRead.mockImplementationOnce(async () => {
      await answer.promise;
      return IOS.map((id) => ({ id, granted: false, canRequestInApp: id === K }));
    });
    await finish(props);
    await view.rerender(<AlarmsStep {...props} leaving />);
    await act(async () => answer.release());
    await flush();

    expect(mockRequest).not.toHaveBeenCalled();
  });

  it("turns nothing on when it ends as the answer is read", async () => {
    phone(IOS, [K]);
    const { props, view } = await renderStep();
    await press(FAJR);
    await finish(props);
    const answer = later();
    mockRead.mockImplementationOnce(async () => {
      await answer.promise;
      return IOS.map((id) => ({ id, granted: true, canRequestInApp: false }));
    });
    await comeBack();
    await view.rerender(<AlarmsStep {...props} leaving />);
    await act(async () => answer.release());
    await flush();

    expect(isOn(FAJR)).toBe(false);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it("keeps the alarm being set, and starts no other", async () => {
    const held = later();
    mockSchedule.mockImplementation(async () => {
      await held.promise;
      return true;
    });
    const { props, view } = await renderStep();
    await press(FAJR);
    await press(FRIDAY);
    await finish(props);
    await view.rerender(<AlarmsStep {...props} leaving />);
    await act(async () => held.release());
    await flush();

    expect(isOn(FAJR)).toBe(true);
    expect(mockCancel).not.toHaveBeenCalled();
    expect(scheduled()).toEqual(new Set([ScheduledAlarmType.FAJR]));
    expect(props.onNext).not.toHaveBeenCalled();
  });
});

describe("an alarm that can't be turned on", () => {
  it("goes back off, names what is missing and where to turn it on later", async () => {
    phone(ANDROID, [], [N]);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);

    expect(requested()).toEqual([N]);
    expect(toggle(FAJR)).not.toBeChecked();
    expect(isOn(FAJR)).toBe(false);
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(screen.getByText(notOn(N))).toBeOnTheScreen();
    expect(screen.getByText(t(LATER))).toBeOnTheScreen();
    expect(t(LATER)).toBe("You can turn alarms on later in Settings, under Alarms.");
    expect(props.onNext).not.toHaveBeenCalled();
    expect(controlProblems()).toEqual([]);

    // With both off, Finish ends the walk and asks nothing again.
    await finish(props);
    expect(requested()).toEqual([N]);
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("gives each refused alarm its line, and where to find both once", async () => {
    phone(IOS, [K]);
    const { props } = await renderStep();
    await press(FAJR);
    await press(FRIDAY);
    await finish(props);
    await comeBack();

    expect(toggle(FAJR)).not.toBeChecked();
    expect(toggle(FRIDAY)).not.toBeChecked();
    expect(screen.getAllByText(notOn(L))).toHaveLength(2);
    expect(screen.getAllByText(t(LATER))).toHaveLength(1);
  });

  it("asks the needed item again when the alarm is chosen again", async () => {
    phone(IOS, [K]);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);
    await comeBack();
    await press(FAJR);
    expect(screen.queryByText(notOn(L))).toBeNull();
    await finish(props);
    await comeBack([L]);

    expect(requested()).toEqual([L, L]);
    expect(isOn(FAJR)).toBe(true);
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("drops the line once the phone can ring, and leaves the switch to the person", async () => {
    phone(IOS, [K]);
    const { props, view } = await renderStep();
    await press(FAJR);
    await finish(props);
    await comeBack();
    expect(screen.getByText(notOn(L))).toBeOnTheScreen();

    mockPhone.granted.add(L);
    mockActiveAt += 1;
    await view.rerender(<AlarmsStep {...props} />);
    await flush();

    expect(screen.queryByText(notOn(L))).toBeNull();
    expect(screen.queryByText(t(LATER))).toBeNull();
    expect(isOn(FAJR)).toBe(false);
  });

  it("keeps the alarm that was set when the phone refuses the other", async () => {
    jest.spyOn(alarmLog, "e").mockImplementation(() => {});
    jest.spyOn(alarmLog, "w").mockImplementation(() => {});
    mockSchedule.mockImplementation(async ({ alarmType }) => alarmType === ScheduledAlarmType.FAJR);
    const { props } = await renderStep();
    await press(FAJR);
    await press(FRIDAY);
    await finish(props);

    expect(toggle(FAJR)).toBeChecked();
    expect(toggle(FRIDAY)).not.toBeChecked();
    expect(screen.getAllByText(t("onboarding.alarm.failed"))).toHaveLength(1);
    expect(props.onNext).not.toHaveBeenCalled();
  });

  it("keeps Fajr's line when only Jumuah is tried next", async () => {
    phone(IOS, [K]);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);
    await comeBack();
    await press(FRIDAY);
    expect(screen.getAllByText(notOn(L))).toHaveLength(1);
    // Fajr's line does not hide that Finish asks for Jumuah.
    expect(screen.getByText(t(ASK))).toBeOnTheScreen();
    await finish(props);
    await comeBack();

    expect(screen.getAllByText(notOn(L))).toHaveLength(2);
  });

  // The following occurrence armed and could not be cancelled: the switch
  // stays on, and the missed next alarm is still said.
  it("says the next alarm was not set when only a later one stays", async () => {
    jest.spyOn(alarmLog, "e").mockImplementation(() => {});
    jest.spyOn(alarmLog, "w").mockImplementation(() => {});
    mockSchedule.mockResolvedValueOnce(false).mockResolvedValue(true);
    mockCancel.mockResolvedValue(false);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);

    expect(isOn(FAJR)).toBe(true);
    expect(screen.getByText(t("onboarding.alarm.failed"))).toBeOnTheScreen();
    expect(props.onNext).not.toHaveBeenCalled();
  });

  // Settings can take a permission away; only a read after it may book.
  it("books nothing when the read after a Settings screen fails", async () => {
    jest.spyOn(AppLogger.create("alarm"), "w").mockImplementation(() => {});
    phone(ANDROID, [N, E, F, O]);
    const { props } = await renderStep();
    await press(FAJR);
    await finish(props);
    expect(requested()).toEqual([B]);
    mockRead.mockRejectedValueOnce(new Error("alarm module down"));
    await comeBack();

    expect(mockSchedule).not.toHaveBeenCalled();
    expect(isOn(FAJR)).toBe(false);
    expect(screen.getByText(t("onboarding.alarm.failed"))).toBeOnTheScreen();
    expect(props.onNext).not.toHaveBeenCalled();
  });

  it("says so when the permissions can't be read", async () => {
    const { props } = await renderStep();
    await press(FAJR);
    jest.spyOn(AppLogger.create("alarm"), "w").mockImplementation(() => {});
    mockRead.mockRejectedValueOnce(new Error("alarm module down"));
    await finish(props);

    expect(isOn(FAJR)).toBe(false);
    expect(screen.getByText(t("onboarding.alarm.failed"))).toBeOnTheScreen();
  });

  it("stays off on a phone with no alarm support", async () => {
    phone([]);
    const { props } = await renderStep();
    await press(FAJR);
    expect(screen.queryByText(t(ASK))).toBeNull();
    await finish(props);

    expect(isOn(FAJR)).toBe(false);
    expect(mockRequest).not.toHaveBeenCalled();
    expect(screen.getByText(t("onboarding.alarm.failed"))).toBeOnTheScreen();
  });

  it("asks for a city, not for permissions, while the default place's times stand", async () => {
    useLocationStore.setState({ lastKnownCoords: null });
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    phone(IOS, [], [K]);
    const { props } = await renderStep();
    expect(screen.getByText(t("alarm.settings.cityNeeded.body"))).toBeOnTheScreen();
    // The default place's Fajr is not this person's.
    expect(toggle(FAJR)).toHaveAccessibleName(t(NAME[FAJR]));
    await press(FAJR);
    expect(screen.queryByText(t(ASK))).toBeNull();
    await finish(props);

    expect(mockRequest).not.toHaveBeenCalled();
    expect(isOn(FAJR)).toBe(false);
    expect(toggle(FAJR)).not.toBeChecked();
    expect(screen.getByText(t("alarm.settings.cityNeeded.title"))).toBeOnTheScreen();
  });
});

it("tells a reader only what the last Finish changed", async () => {
  phone(IOS, [K]);
  const { props } = await renderStep();
  const said = listen();
  await press(FAJR);
  await press(FRIDAY);
  await finish(props);
  await comeBack();
  const line = notOn(L);
  expect(said()).toEqual([`${t(NAME[FAJR])}, ${line}. ${t(NAME[FRIDAY])}, ${line}. ${t(LATER)}`]);

  // The switch says its own state; Jumuah's line has not changed.
  await press(FAJR);
  expect(screen.getByText(line)).toBeOnTheScreen();
  expect(said()).toHaveLength(1);

  await finish(props);
  await comeBack();
  expect(said().slice(1)).toEqual([`${t(NAME[FAJR])}, ${line}. ${t(LATER)}`]);

  // The same answer again is said again.
  await press(FAJR);
  await finish(props);
  await comeBack();
  expect(said()).toHaveLength(3);
});

it("speaks the line about later wherever it shows it", async () => {
  // Stored as on, but with no city it has no times to ring at: it reads as off.
  useLocationStore.setState({ lastKnownCoords: null });
  usePrayerTimesStore.setState({ usingDefaultLocation: true });
  useAlarmSettingsStore.getState().setEnabled(FAJR, true);
  const { props } = await renderStep();
  const said = listen();
  expect(toggle(FAJR)).not.toBeChecked();
  await press(FAJR);
  await finish(props);

  expect(screen.getByText(t(LATER))).toBeOnTheScreen();
  expect(said()).toEqual([
    `${t(NAME[FAJR])}, ${t("alarm.settings.cityNeeded.title")}. ${t(LATER)}`,
  ]);
});

it("reads whole in Arabic", async () => {
  await act(() => i18n.changeLanguage(AppLocale.AR));
  useAppStore.setState({ locale: AppLocale.AR });
  await renderStep();

  // Arabic VoiceOver misreads clock digits, so the time is said in words.
  expect(screen.getByText(/^يرنّ عند .*[\d٠-٩]/)).toBeOnTheScreen();
  expect(toggle(FAJR)).toHaveAccessibleName(/يرنّ عند/);
  expect(toggle(FAJR)).not.toHaveAccessibleName(/:/);
  const { minutesBefore } = useAlarmSettingsStore.getState().friday.timing;
  expect(
    screen.getByText(t("onboarding.alarms.fridayTime", { count: minutesBefore }))
  ).toBeOnTheScreen();
  expect(controlProblems()).toEqual([]);
  expect(t(STILL_ON)).toBe('ما زال المنبّه مفعّلًا. يمكنك إيقافه من "الإعدادات"، ثم "المنبّهات"');
  expect(t(LATER)).toBe('يمكنك تشغيل المنبّهات لاحقًا من "الإعدادات"، ثم "المنبّهات".');
});

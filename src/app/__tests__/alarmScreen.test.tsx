import { hostNodesIn, styleOf, type HostElement } from "@/test-helpers/text";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo, View, type ViewStyle } from "react-native";
import { withRepeat } from "react-native-reanimated";
import * as ExpoAlarm from "expo-alarm";
import { Theme } from "tamagui";

import AlarmTriggeredScreen from "@/app/alarm";
import { COUNTDOWN_PART } from "@/components/ui/countdown";
import { PANE_PART } from "@/components/ui/pane-pair";
import {
  RINGING_CALL,
  RINGING_HALO,
  RINGING_MAX_WIDTH,
  RINGING_PART,
} from "@/constants/AlarmRinging";
import { BRIGHTNESS, NEDAA_DARK, NEDAA_LIGHT, RINGING_GROUND } from "@/constants/Palette";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import {
  EMERGENCY_QUIET_ALLOWANCE,
  EMERGENCY_QUIET_MS,
  EMERGENCY_QUIET_PART,
} from "@/constants/EmergencyQuiet";
import { ScheduledAlarmType } from "@/enums/alarm";
import { SCREENSHOT_ALARM_TASK } from "@/constants/Screenshot";
import { WAKE_TASK_ID } from "@/constants/WakeTask";
import { AppDirection, AppLocale, AppMode, TextSize } from "@/enums/app";
import { useAlarmPrayer } from "@/hooks/useAlarmPrayer";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useEmergencyQuietStore } from "@/stores/emergencyQuiet";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { quietControl } from "@/test-helpers/quietControl";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, WINDOW_ROWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost, layOutHostRows } from "@/test-helpers/yogaPlacement";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { deviceTimeZone } from "@/utils/date";
import { NEW_QUIET_LEDGER, recordUse, setAllowance } from "@/utils/emergencyQuiet";
import type { TaskRunSnapshot } from "@/utils/taskRun";

const FIRST_ALARM_ID = "alarm-1";
const SECOND_ALARM_ID = "alarm-2";
let mockAlarmId = FIRST_ALARM_ID;
/** A type no alarm is scheduled with, as a stale or hand-made link carries. */
const UNKNOWN_ALARM_TYPE = "unknown";
let mockAlarmType: string = ScheduledAlarmType.JUMMAH;

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-alarm", () => ({ ...jest.requireActual("expo-alarm") }));
jest.mock("@/hooks/useAlarmPrayer", () => {
  const { useAlarmPrayer } = jest.requireActual("@/hooks/useAlarmPrayer");
  return { useAlarmPrayer: jest.fn(useAlarmPrayer) };
});
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
/** The task param a screenshot link adds, and whether screenshot mode is on. */
const mockShot = { task: undefined as string | undefined, mode: false };
jest.mock("@/screenshot-mode/flag", () => ({
  // Some modules read the flag at import, before mockShot is assigned.
  get IS_SCREENSHOT_MODE() {
    return mockShot?.mode ?? false;
  },
}));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({
    alarmType: mockAlarmType,
    alarmId: mockAlarmId,
    task: mockShot.task,
  }),
  Stack: { Screen: () => null },
}));
// 18:10 on the device clock, whatever zone the device is in.
const EVENING = new Date(2026, 8, 25, 18, 10);
let mockNow = EVENING;
jest.mock("@/hooks/useMinuteClock", () => ({
  useMinuteClock: () => mockNow,
}));
/** The stand-ins' names, which say what the screen handed them. */
const mockLabel = {
  START: "open task",
  SOUNDING: "task, sounding",
  SNOOZED: "task, snoozed",
  RESUMED: "task, resumed",
  SHELL_STOP: "stop from task",
  SOLVE_LAST: "solve the last task",
  START_STOP: "stop, no task",
  ANSWER: "answer",
} as const;
/** How often each part mounted: a remount would restart its sound or its run. */
const mockMounts = { shell: 0, screen: 0 };
type MockShellProps = {
  onBack: (saved: TaskRunSnapshot) => void;
  onStop: () => void;
  onComplete: () => void;
  onQuietStart: () => void;
  onQuietEnd: () => void;
  audible: boolean;
  resume?: TaskRunSnapshot;
  solved: unknown;
};
type MockStartProps = { onStart: () => void; onStop: () => void; ref?: { current: unknown } };
/** The ref the screen handed the main button's stand-in. */
const mockStart: { ref?: { current: unknown } } = {};
// Stand-ins whose press reaches the screen's wiring.
jest.mock("@/components/alarm/challenges", () => {
  const { createElement, useEffect, useState } = jest.requireActual("react");
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const press = (label: string, onPress: () => void) =>
    createElement(
      Pressable,
      { accessibilityRole: "button", onPress },
      createElement(Text, null, label)
    );
  const { FIRST_POSITION } = jest.requireActual("@/utils/taskRun");
  const { startTaskClock } = jest.requireActual("@/utils/taskClock");
  const { WAY_OUT_SOUNDING_SECONDS } = jest.requireActual("@/constants/WakeTaskShell");
  const saved = () => ({
    clock: {
      ...startTaskClock(0, 0),
      soundingMs: mockRun.wayOut ? WAY_OUT_SOUNDING_SECONDS * 1000 : 0,
    },
    position: FIRST_POSITION,
    drawn: {},
  });
  const Shell = ({
    onBack,
    onStop,
    onComplete,
    onQuietStart,
    onQuietEnd,
    audible,
    resume,
    solved,
  }: MockShellProps) => {
    const [done, setDone] = useState(false);
    // Counted once per mount: a remount starts the run again.
    const [answers, setAnswers] = useState(() => {
      mockMounts.shell += 1;
      return 0;
    });
    // As the real shell: the sound pauses while the task runs and comes back when it closes.
    useEffect(() => {
      onQuietStart();
      return onQuietEnd;
    }, [onQuietStart, onQuietEnd]);
    return createElement(
      View,
      null,
      press(`${mockLabel.ANSWER} ${answers}`, () => setAnswers((count: number) => count + 1)),
      press(resume ? mockLabel.RESUMED : audible ? mockLabel.SOUNDING : mockLabel.SNOOZED, () =>
        onBack(saved())
      ),
      press(mockLabel.SHELL_STOP, onStop),
      press(mockLabel.SOLVE_LAST, () => {
        setDone(true);
        onComplete();
      }),
      done ? solved : null
    );
  };
  return {
    TaskStart: ({ onStart, onStop, ref }: MockStartProps) => {
      mockStart.ref = ref;
      return createElement(
        View,
        null,
        createElement(
          Pressable,
          { accessibilityRole: "button", onPress: onStart, ref },
          createElement(Text, null, mockLabel.START)
        ),
        press(mockLabel.START_STOP, onStop)
      );
    },
    TaskShell: Shell,
  };
});
/** Whether the run Back leaves has shown its way out. */
const mockRun = { wayOut: false };
const QUIET_CONTROL = quietControl();
const mockScreen = {
  handleChallengeComplete: jest.fn(),
  handlePlainStop: jest.fn(),
  handleClose: jest.fn(),
  handleStop: jest.fn(),
  handleSnooze: jest.fn(),
  handleQuietStart: jest.fn(),
  handleQuietEnd: jest.fn(),
  isSnoozed: false,
  isDismissed: false,
  snoozeEndTime: null as Date | null,
  snoozeTimeRemaining: 0,
  snoozeIsOpen: false,
  snoozeEnabled: true,
  remainingSnoozes: 1,
  tasks: [{ id: WAKE_TASK_ID.MATH, steps: 1 }],
  emergency: QUIET_CONTROL,
};
const SNOOZE_MINUTES = 5;
jest.mock("@/hooks/useAlarmScreen", () => ({
  useAlarmScreen: () => {
    const { useState } = jest.requireActual("react");
    // Counted once per mount: a remount would start the sound a second time.
    useState(() => {
      mockMounts.screen += 1;
      return null;
    });
    return {
      isSnoozed: mockScreen.isSnoozed,
      isDismissed: mockScreen.isDismissed,
      snoozeEndTime: mockScreen.snoozeEndTime,
      snoozeTimeRemaining: mockScreen.snoozeTimeRemaining,
      snoozeIsOpen: mockScreen.snoozeIsOpen,
      snoozeEnabled: mockScreen.snoozeEnabled,
      snoozeMinutes: SNOOZE_MINUTES,
      remainingSnoozes: mockScreen.remainingSnoozes,
      tasks: mockScreen.tasks,
      handleChallengeComplete: mockScreen.handleChallengeComplete,
      handlePlainStop: mockScreen.handlePlainStop,
      handleClose: mockScreen.handleClose,
      handleStop: mockScreen.handleStop,
      handleSnooze: mockScreen.handleSnooze,
      handleQuietStart: mockScreen.handleQuietStart,
      handleQuietEnd: mockScreen.handleQuietEnd,
      emergency: mockScreen.emergency,
    };
  },
}));

/** Friday 25 September 2026, Jumuah at 12:10 in the prayer's zone. */
const DAY: DayPrayerTimes = {
  date: 20260925,
  timezone: "UTC",
  timings: {
    [PRAYER_ID.FAJR]: "2026-09-25T04:30:00.000Z",
    [PRAYER_ID.DHUHR]: "2026-09-25T12:10:00.000Z",
    [PRAYER_ID.ASR]: "2026-09-25T15:20:00.000Z",
    [PRAYER_ID.MAGHRIB]: "2026-09-25T18:05:00.000Z",
    [PRAYER_ID.ISHA]: "2026-09-25T19:25:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: "2026-09-25T05:50:00.000Z",
    [OTHER_TIMING.SUNSET]: "2026-09-25T18:05:00.000Z",
  } as DayPrayerTimes["otherTimings"],
};

// Read in each test, after the screen's language is set.
const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);
const ringingAt = (alarm: string, time: string) =>
  t("a11y.alarm.ringingAt", { alarm: t(alarm), time });
const snoozeName = () =>
  t("a11y.join", {
    first: t("alarm.ringing.snooze", { count: SNOOZE_MINUTES }),
    second: t("alarm.ringing.snoozesLeft", { count: mockScreen.remainingSnoozes }),
  });
const quietName = () => t("alarm.quiet.button");
/** The ringing column's look on a phone, as it was before panes: any change here shows. */
const PIN = {
  GUTTER: 20,
  COLUMN: {
    flex: 1,
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    paddingLeft: 20,
    paddingRight: 20,
    paddingTop: 0,
    paddingBottom: 0,
  },
  TIME: { alignItems: "center", justifyContent: "center", paddingTop: 24, paddingBottom: 24 },
  RING: { width: 316, height: 316 },
  FOOT: { gap: 12, paddingBottom: 24 },
  FOOT_SCROLL: { flexGrow: 0, flexShrink: 1 },
} as const;

describe("AlarmTriggeredScreen", () => {
  beforeAll(() => act(() => i18n.changeLanguage(AppLocale.AR)));
  afterAll(() => act(() => i18n.changeLanguage(AppLocale.EN)));
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useReducedMotion).mockReturnValue(false);
    mockAlarmType = ScheduledAlarmType.JUMMAH;
    mockAlarmId = FIRST_ALARM_ID;
    mockNow = EVENING;
    mockScreen.isSnoozed = false;
    mockScreen.isDismissed = false;
    mockScreen.snoozeEndTime = null;
    mockScreen.snoozeTimeRemaining = 0;
    mockScreen.snoozeIsOpen = false;
    mockScreen.snoozeEnabled = true;
    mockScreen.remainingSnoozes = 1;
    mockScreen.tasks = [{ id: WAKE_TASK_ID.MATH, steps: 1 }];
    mockScreen.emergency = QUIET_CONTROL;
    mockRun.wayOut = false;
    mockShot.task = undefined;
    mockShot.mode = false;
    mockMounts.shell = 0;
    mockMounts.screen = 0;
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({
      use24HourTime: false,
      useWesternNumerals: false,
      textSize: TextSize.DEFAULT,
    });
    usePrayerTimesStore.setState({ todayTimings: DAY, tomorrowTimings: null });
    useEmergencyQuietStore.setState({ ledger: NEW_QUIET_LEDGER });
    // The route opens the screen only for the alarm that is ringing.
    jest.spyOn(ExpoAlarm, "getPendingChallenge").mockImplementation(() =>
      Promise.resolve({
        alarmId: mockAlarmId,
        alarmType: ScheduledAlarmType.JUMMAH,
        title: "",
        timestamp: 0,
      })
    );
  });

  describe("ringing with a task", () => {
    it("reads active alarm prayer data through one hook per render", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);
      expect(useAlarmPrayer).toHaveBeenCalledTimes(1);
    });

    it("heads the screen with the prayer and its time, spoken in words", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByText(t("alarm.ringing.prayerAlarm"))).toBeVisible();
      expect(screen.getByText(t("prayerTimes.jumuah"))).toBeVisible();
      expect(screen.getByText("١٢:١٠")).toBeVisible();
      expect(screen.getByText("م")).toBeVisible();
      expect(
        screen.getByRole("header", {
          name: ringingAt("alarm.types.friday", "الثانية عشرة و١٠ دقائق ظهرًا"),
        })
      ).toBeVisible();
    });

    it("offers the task's start, and nothing else", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByRole("button", { name: mockLabel.START })).toBeVisible();
    });

    it("moves the reader's focus to the main button once", async () => {
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockClear();
      await renderWithTheme(<AlarmTriggeredScreen />);
      await act(() => usePreferencesStore.setState({ use24HourTime: true }));

      expect(focus).toHaveBeenCalledTimes(1);
      // Compared by identity: deep equality walks the host instance's tree.
      const [node, event] = focus.mock.calls[0];
      expect(node === mockStart.ref?.current && node !== undefined).toBe(true);
      expect(event).toBe("focus");
      focus.mockRestore();
    });

    it("speaks the wall clock as the time now while no prayer times are stored", async () => {
      mockAlarmType = ScheduledAlarmType.FAJR;
      usePrayerTimesStore.setState({ todayTimings: null, tomorrowTimings: null });
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByText(t("prayerTimes.fajr"))).toBeVisible();
      expect(screen.getByText("٦:١٠")).toBeVisible();
      expect(
        screen.getByRole("header", {
          name: t("a11y.alarm.currentTime", { time: "السادسة و١٠ دقائق مساءً" }),
        })
      ).toBeVisible();
    });

    it("breathes the ring around the time", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByTestId(RINGING_PART.HALO, { includeHiddenElements: true })).toBeTruthy();
      expect(withRepeat).toHaveBeenCalled();
    });

    it("holds the ring still under Reduce Motion", async () => {
      jest.mocked(useReducedMotion).mockReturnValue(true);
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByTestId(RINGING_PART.HALO, { includeHiddenElements: true })).toBeTruthy();
      expect(withRepeat).not.toHaveBeenCalled();
    });

    // The ringing alarm is announced once per screen, not on every re-render.
    it("announces the alarm once while it stays on screen", async () => {
      // React Native's test setup already mocks it, so earlier tests' calls count.
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
      await renderWithTheme(<AlarmTriggeredScreen />);
      await act(() => usePrayerTimesStore.setState({ tomorrowTimings: DAY }));
      await act(() => usePreferencesStore.setState({ use24HourTime: true }));

      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(
        t("a11y.alarm.ringingAnnouncement", { prayer: t("prayerTimes.jumuah") })
      );
      announce.mockRestore();
    });
  });

  describe("the Fajr adhan's words", () => {
    const CALL = RINGING_CALL[ScheduledAlarmType.FAJR]?.words ?? "";
    const MEANING = "Prayer is better than sleep";
    const inLocale = (locale: AppLocale) =>
      act(async () => {
        await i18n.changeLanguage(locale);
        useAppStore.setState({ locale });
      });
    beforeEach(() => {
      mockAlarmType = ScheduledAlarmType.FAJR;
    });
    afterEach(() => inLocale(AppLocale.AR));

    it.each([AppLocale.EN, AppLocale.AR])(
      "are said in an Arabic voice after the time and before the buttons in %s",
      async (locale) => {
        await inLocale(locale);
        await renderWithTheme(<AlarmTriggeredScreen />);

        const call = screen.getByText(CALL);
        expect(call.props.accessibilityLanguage).toBe(AppLocale.AR);
        const read = hostNodesIn(screen.getByTestId(RINGING_PART.GROUND));
        const heading = read.indexOf(screen.getByRole("header"));
        expect(read.indexOf(call)).toBeGreaterThan(heading);
        const start = screen.getByRole("button", { name: mockLabel.START });
        expect(read.indexOf(call)).toBeLessThan(read.indexOf(start));
      }
    );

    it("have their meaning below in English, and none in Arabic", async () => {
      await inLocale(AppLocale.EN);
      const { unmount } = await renderWithTheme(<AlarmTriggeredScreen />);
      expect(screen.getByText(MEANING)).toBeVisible();
      await unmount();

      await inLocale(AppLocale.AR);
      await renderWithTheme(<AlarmTriggeredScreen />);
      expect(screen.getAllByText(CALL)).toHaveLength(1);
      expect(screen.queryByText(MEANING)).toBeNull();
    });

    it("stand outside the ring, which keeps the time at its centre", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      const room = hostNodesIn(screen.getByTestId(RINGING_PART.RING_ROOM));
      expect(room).toContain(screen.getByRole("header"));
      expect(room).toContain(
        screen.getByTestId(RINGING_PART.HALO, { includeHiddenElements: true })
      );
      expect(room).not.toContain(screen.getByText(CALL));
    });

    it.each([
      [RINGING_HALO.SIZE, 1],
      [RINGING_HALO.SIZE - 1, 0],
    ])("in a room %i high keep %i rings behind the time", async (height, rings) => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      await fireEvent(screen.getByTestId(RINGING_PART.RING_ROOM), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 335, height } },
      });
      expect(
        screen.queryAllByTestId(RINGING_PART.HALO, { includeHiddenElements: true })
      ).toHaveLength(rings);
      expect(screen.getByText(CALL)).toBeVisible();
      expect(screen.getByRole("header")).toBeVisible();
    });

    it.each([ScheduledAlarmType.JUMMAH, ScheduledAlarmType.CUSTOM])(
      "stay off the %s alarm",
      async (type) => {
        mockAlarmType = type;
        await renderWithTheme(<AlarmTriggeredScreen />);

        expect(screen.queryByText(CALL)).toBeNull();
        expect(screen.queryByTestId(RINGING_PART.RING_ROOM)).toBeNull();
      }
    );
  });

  describe("an alarm with no prayer", () => {
    beforeEach(() => {
      mockAlarmType = UNKNOWN_ALARM_TYPE;
    });

    // Arabic speech rewrites clock digits, so labels speak the time in words.
    it("shows the wall clock under the alarm's name, spoken as evening", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.queryByText(t("alarm.ringing.prayerAlarm"))).toBeNull();
      expect(screen.getByText(t("alarm.types.custom"))).toBeVisible();
      expect(screen.getByText("٦:١٠")).toBeVisible();
      expect(
        screen.getByRole("header", {
          name: ringingAt("alarm.types.custom", "السادسة و١٠ دقائق مساءً"),
        })
      ).toBeVisible();
    });

    it("announces a ringing alarm, naming no prayer", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(t("a11y.alarm.ringingCustom"));
      announce.mockRestore();
    });

    // Asr ends at sunset, so the clock past the day's sunset reads as evening.
    it("speaks the clock past its day's sunset as evening, before six", async () => {
      mockNow = new Date(2026, 8, 25, 17, 45);
      const sunset = new Date(2026, 8, 25, 17, 40).toISOString();
      usePrayerTimesStore.setState({
        todayTimings: {
          ...DAY,
          timezone: deviceTimeZone(),
          otherTimings: { ...DAY.otherTimings, [OTHER_TIMING.SUNSET]: sunset },
        },
      });
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(
        screen.getByRole("header", {
          name: ringingAt("alarm.types.custom", "الخامسة و٤٥ دقيقة مساءً"),
        })
      ).toBeVisible();
    });
  });

  describe("an alarm with no task", () => {
    it("stops at its one press, through the plain stop", async () => {
      const user = userEvent.setup();
      mockScreen.tasks = [];
      await renderWithTheme(<AlarmTriggeredScreen />);

      await user.press(screen.getByRole("button", { name: mockLabel.START_STOP }));

      expect(mockScreen.handlePlainStop).toHaveBeenCalledTimes(1);
      expect(mockScreen.handleStop).not.toHaveBeenCalled();
      expect(mockScreen.handleChallengeComplete).not.toHaveBeenCalled();
    });
  });

  describe("snooze", () => {
    it("shows its length and that it is the last, and snoozes at a press", async () => {
      const user = userEvent.setup();
      mockScreen.snoozeIsOpen = true;
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByText(t("alarm.ringing.snooze", { count: SNOOZE_MINUTES }))).toBeVisible();
      expect(screen.getByText(t("alarm.ringing.snoozesLeft", { count: 1 }))).toBeVisible();
      await user.press(screen.getByRole("button", { name: snoozeName() }));

      expect(mockScreen.handleSnooze).toHaveBeenCalledTimes(1);
    });

    it.each([2, 3, 11])("says %i snoozes left without drawing them", async (left) => {
      const user = userEvent.setup();
      mockScreen.snoozeIsOpen = true;
      mockScreen.remainingSnoozes = left;
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByText(t("alarm.ringing.snooze", { count: SNOOZE_MINUTES }))).toBeVisible();
      expect(screen.queryByText(t("alarm.ringing.snoozesLeft", { count: left }))).toBeNull();
      await user.press(screen.getByRole("button", { name: snoozeName() }));

      expect(mockScreen.handleSnooze).toHaveBeenCalledTimes(1);
    });

    it("keeps its place with a line once the snoozes are used up", async () => {
      mockScreen.remainingSnoozes = 0;
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.queryByRole("button", { name: snoozeName() })).toBeNull();
      expect(screen.getByTestId(RINGING_PART.SNOOZE_OFF)).toHaveTextContent(
        t("alarm.ringing.snoozeUsedUp")
      );
    });

    it("says snooze is off for an alarm that has none", async () => {
      mockScreen.snoozeEnabled = false;
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByTestId(RINGING_PART.SNOOZE_OFF)).toHaveTextContent(
        t("alarm.ringing.snoozeOff")
      );
    });
  });

  describe("snoozed", () => {
    beforeEach(() => {
      mockScreen.isSnoozed = true;
      mockScreen.snoozeEndTime = new Date(EVENING.getTime() + 5 * 60_000);
      mockScreen.snoozeTimeRemaining = 90;
    });

    it("counts down in the locale's digits and says the minutes left in words", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByRole("header", { name: t("alarm.snoozed") })).toBeVisible();
      expect(
        screen.getByLabelText(t("a11y.alarm.countdown", { time: t("common.minute", { count: 2 }) }))
      ).toBeVisible();
      const row = screen.getByTestId(COUNTDOWN_PART.ROW, { includeHiddenElements: true });
      expect(row).toHaveTextContent(/[٠-٩]/);
      expect(row).not.toHaveTextContent(/[0-9]/);
      expect(screen.getByText(t("alarm.untilRingsAgain"))).toBeVisible();
    });

    it("draws no ring and no snooze", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.queryByTestId(RINGING_PART.HALO, { includeHiddenElements: true })).toBeNull();
      expect(screen.queryByTestId(RINGING_PART.SNOOZE_OFF)).toBeNull();
    });
  });

  describe("the task", () => {
    it("caps the running task at the ringing column width", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);
      await userEvent.press(screen.getByRole("button", { name: mockLabel.START }));
      let node: HostElement | null = screen.getByRole("button", { name: mockLabel.SOUNDING });
      while (node && styleOf(node)?.maxWidth !== RINGING_MAX_WIDTH) node = node.parent;
      expect(node).not.toBeNull();
    });

    it("opens with the task running for a screenshot that asks for it", async () => {
      mockShot.mode = true;
      mockShot.task = SCREENSHOT_ALARM_TASK.OPEN;
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByRole("button", { name: mockLabel.SOUNDING })).toBeVisible();
      expect(screen.queryByRole("button", { name: mockLabel.START })).toBeNull();
    });

    it("opens the task when a film's step sets the param after the ring", async () => {
      mockShot.mode = true;
      const { rerender } = await renderWithTheme(<AlarmTriggeredScreen />);
      expect(screen.getByRole("button", { name: mockLabel.START })).toBeVisible();

      mockShot.task = SCREENSHOT_ALARM_TASK.OPEN;
      await rerender(<AlarmTriggeredScreen />);

      expect(screen.getByRole("button", { name: mockLabel.SOUNDING })).toBeVisible();
    });

    it("ignores the task param outside screenshot mode", async () => {
      mockShot.task = SCREENSHOT_ALARM_TASK.OPEN;
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByRole("button", { name: mockLabel.START })).toBeVisible();
    });

    it("opens over the ringing screen, and back returns to it", async () => {
      const user = userEvent.setup();
      await renderWithTheme(<AlarmTriggeredScreen />);

      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      expect(screen.queryByRole("button", { name: mockLabel.START })).toBeNull();

      await user.press(screen.getByRole("button", { name: mockLabel.SOUNDING }));
      expect(screen.getByRole("button", { name: mockLabel.START })).toBeVisible();
    });

    it("hands its stop to the screen's stop, not to its solve", async () => {
      const user = userEvent.setup();
      await renderWithTheme(<AlarmTriggeredScreen />);

      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      await user.press(screen.getByRole("button", { name: mockLabel.SHELL_STOP }));

      expect(mockScreen.handleStop).toHaveBeenCalledTimes(1);
      expect(mockScreen.handleChallengeComplete).not.toHaveBeenCalled();
    });

    it("closes when a snooze starts, and opens silent in the snooze", async () => {
      const user = userEvent.setup();
      const { rerender } = await renderWithTheme(<AlarmTriggeredScreen />);
      await user.press(screen.getByRole("button", { name: mockLabel.START }));

      mockScreen.isSnoozed = true;
      mockScreen.snoozeEndTime = new Date(EVENING.getTime() + 5 * 60_000);
      await rerender(<AlarmTriggeredScreen />);
      expect(screen.queryByRole("button", { name: mockLabel.SOUNDING })).toBeNull();

      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      expect(screen.getByRole("button", { name: mockLabel.SNOOZED })).toBeVisible();
    });

    it("resumes the run Back left when it opens again", async () => {
      const user = userEvent.setup();
      await renderWithTheme(<AlarmTriggeredScreen />);

      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      await user.press(screen.getByRole("button", { name: mockLabel.SOUNDING }));
      await user.press(screen.getByRole("button", { name: mockLabel.START }));

      expect(screen.getByRole("button", { name: mockLabel.RESUMED })).toBeVisible();
    });

    it("closes when the snooze ends, and starts the run afresh", async () => {
      const user = userEvent.setup();
      mockScreen.isSnoozed = true;
      mockScreen.snoozeEndTime = new Date(EVENING.getTime() + 5 * 60_000);
      const { rerender } = await renderWithTheme(<AlarmTriggeredScreen />);
      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      await user.press(screen.getByRole("button", { name: mockLabel.SNOOZED }));
      await user.press(screen.getByRole("button", { name: mockLabel.START }));

      mockScreen.isSnoozed = false;
      mockScreen.snoozeEndTime = null;
      await rerender(<AlarmTriggeredScreen />);
      expect(screen.queryByRole("button", { name: mockLabel.RESUMED })).toBeNull();

      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      expect(screen.getByRole("button", { name: mockLabel.SOUNDING })).toBeVisible();
    });
  });

  describe("the last task solved", () => {
    it("says the alarm stopped and when Jumuah began, and Close leaves", async () => {
      const user = userEvent.setup();
      await renderWithTheme(<AlarmTriggeredScreen />);
      await user.press(screen.getByRole("button", { name: mockLabel.START }));

      await user.press(screen.getByRole("button", { name: mockLabel.SOLVE_LAST }));

      expect(mockScreen.handleChallengeComplete).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("header", { name: t("alarm.solved.title") })).toBeVisible();
      const prayer = t("prayerTimes.jumuah");
      expect(screen.getByText(t("alarm.solved.began", { prayer, time: "١٢:١٠ م" }))).toBeVisible();

      await user.press(screen.getByRole("button", { name: t("alarm.guide.done") }));
      expect(mockScreen.handleClose).toHaveBeenCalledTimes(1);
    });

    it("leaves nothing of a solved alarm to the next alarm's screen", async () => {
      const user = userEvent.setup();
      const { rerender } = await renderWithTheme(<AlarmTriggeredScreen />);
      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      await user.press(screen.getByRole("button", { name: mockLabel.SOLVE_LAST }));

      mockAlarmId = SECOND_ALARM_ID;
      await rerender(<AlarmTriggeredScreen />);

      expect(await screen.findByRole("button", { name: mockLabel.START })).toBeVisible();
      expect(screen.queryByRole("header", { name: t("alarm.solved.title") })).toBeNull();
    });
  });

  describe("emergency quiet", () => {
    it("is offered under the task's start, and asks to confirm", async () => {
      const user = userEvent.setup();
      await renderWithTheme(<AlarmTriggeredScreen />);

      await user.press(screen.getByRole("button", { name: quietName() }));

      expect(QUIET_CONTROL.open).toHaveBeenCalledTimes(1);
    });

    it("covers snooze with its confirm", async () => {
      mockScreen.snoozeIsOpen = true;
      const { rerender } = await renderWithTheme(<AlarmTriggeredScreen />);
      expect(screen.getByRole("button", { name: snoozeName() })).toBeVisible();

      mockScreen.emergency = { ...QUIET_CONTROL, confirming: true };
      await rerender(<AlarmTriggeredScreen />);

      expect(screen.getByTestId(EMERGENCY_QUIET_PART.CONFIRM)).toBeVisible();
      expect(screen.queryByRole("button", { name: snoozeName() })).toBeNull();
    });

    it("gives snooze back once the way out takes the confirm away", async () => {
      const user = userEvent.setup();
      mockScreen.snoozeIsOpen = true;
      mockScreen.emergency = { ...QUIET_CONTROL, confirming: true };
      mockRun.wayOut = true;
      await renderWithTheme(<AlarmTriggeredScreen />);

      await user.press(screen.getByRole("button", { name: mockLabel.START }));
      await user.press(screen.getByRole("button", { name: mockLabel.SOUNDING }));

      expect(screen.queryByTestId(EMERGENCY_QUIET_PART.CONFIRM)).toBeNull();
      expect(screen.queryByRole("button", { name: quietName() })).toBeNull();
      expect(screen.getByRole("button", { name: snoozeName() })).toBeVisible();
    });

    it("shows the re-ring while it runs, holds the ring still, and keeps the task silent", async () => {
      const user = userEvent.setup();
      mockScreen.emergency = {
        ...QUIET_CONTROL,
        quietUntil: EVENING.getTime() + EMERGENCY_QUIET_MS,
      };
      await renderWithTheme(<AlarmTriggeredScreen />);
      expect(screen.getByTestId(EMERGENCY_QUIET_PART.BANNER)).toBeVisible();
      expect(screen.queryByTestId(RINGING_PART.SNOOZE_OFF)).toBeNull();
      expect(withRepeat).not.toHaveBeenCalled();

      await user.press(screen.getByRole("button", { name: mockLabel.START }));

      expect(screen.getByRole("button", { name: mockLabel.SNOOZED })).toBeVisible();
    });

    it("says the quiet was used once it has rung again", async () => {
      mockScreen.emergency = { ...QUIET_CONTROL, used: true };
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByTestId(EMERGENCY_QUIET_PART.USED)).toBeVisible();
      expect(screen.queryByRole("button", { name: quietName() })).toBeNull();
    });

    it("says when the next quiet comes once the month's are spent", async () => {
      const one = setAllowance(NEW_QUIET_LEDGER, EMERGENCY_QUIET_ALLOWANCE.ONE, EVENING.getTime());
      useEmergencyQuietStore.setState({ ledger: recordUse(one, EVENING.getTime()) ?? one });
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.getByTestId(EMERGENCY_QUIET_PART.NONE_LEFT)).toBeVisible();
      expect(screen.queryByRole("button", { name: quietName() })).toBeNull();
    });
  });
  // The ringing screens take the app's theme; a night alarm finds it dark by Adaptive.
  describe("the theme", () => {
    const ground = () => screen.getByTestId(RINGING_PART.GROUND);
    const name = () => screen.getByText(t("prayerTimes.jumuah"));

    it("rings on the day's ground in the light theme", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(ground()).toHaveStyle({ backgroundColor: RINGING_GROUND[BRIGHTNESS.LIGHT].base.hex });
      expect(name()).toHaveStyle({ color: NEDAA_LIGHT.fg.hex });
    });

    it("rings on the night's ground in the dark theme", async () => {
      await renderWithTheme(
        <Theme name={AppMode.DARK}>
          <AlarmTriggeredScreen />
        </Theme>
      );

      expect(ground()).toHaveStyle({ backgroundColor: RINGING_GROUND[BRIGHTNESS.DARK].base.hex });
      expect(name()).toHaveStyle({ color: NEDAA_DARK.fg.hex });
    });

    it.each([
      [AppMode.LIGHT, BRIGHTNESS.LIGHT],
      [AppMode.DARK, BRIGHTNESS.DARK],
    ] as const)("counts a snooze down in the %s theme", async (mode, brightness) => {
      mockScreen.isSnoozed = true;
      mockScreen.snoozeEndTime = new Date(EVENING.getTime() + 5 * 60_000);
      mockScreen.snoozeTimeRemaining = 90;
      await renderWithTheme(
        <Theme name={mode}>
          <AlarmTriggeredScreen />
        </Theme>
      );

      expect(ground()).toHaveStyle({ backgroundColor: RINGING_GROUND[brightness].base.hex });
      expect(screen.getByText(t("alarm.snoozed"))).toBeVisible();
    });
  });

  // A foldable opens or turns while the alarm rings: Android keeps the activity, so
  // only the window changes, and the screen must keep everything it holds.
  describe("in a window that changes size", () => {
    const WINDOW_ID = "window";
    /** The open foldable upright holds one pane; turned, the time and the task fit side by side. */
    const UPRIGHT = WINDOWS.foldEmulator;
    const TURNED = { width: UPRIGHT.height, height: UPRIGHT.width };
    const heading = () =>
      screen.getByRole("header", {
        name: ringingAt("alarm.types.friday", "الثانية عشرة و١٠ دقائق ظهرًا"),
      });
    const mainButton = () => screen.getByRole("button", { name: mockLabel.START });
    /** The screen drawn in a window of this height, so Yoga can place it in rows. */
    const renderIn = (height: number) =>
      renderWithTheme(
        <View testID={WINDOW_ID} style={{ height }}>
          <AlarmTriggeredScreen />
        </View>
      );
    const ancestor = (view: HostElement, holds: (style: ViewStyle) => boolean) => {
      for (let node: HostElement | null = view; node; node = node.parent) {
        if (holds(styleOf(node) ?? {})) return node;
      }
      throw new Error("no such ancestor");
    };
    const within = (outer: HostElement | string, view: HostElement) => {
      for (let node: HostElement | null = view; node; node = node.parent) {
        if (typeof outer === "string" ? node.props.testID === outer : node === outer) return true;
      }
      return false;
    };

    afterEach(() => setWindow(PHONE));

    it("draws a phone's one column, unchanged", async () => {
      await renderWithTheme(<AlarmTriggeredScreen />);

      expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
      const column = ancestor(mainButton(), (style) => style.maxWidth === RINGING_MAX_WIDTH);
      expect(styleOf(column)).toMatchObject(PIN.COLUMN);
      // The time fills what the foot leaves and sits in its middle, over the ring.
      const time = ancestor(heading(), (style) => style.flex === 1);
      expect(styleOf(time)).toMatchObject(PIN.TIME);
      expect(screen.getByTestId(RINGING_PART.HALO, { includeHiddenElements: true })).toHaveStyle(
        PIN.RING
      );
      const halo = screen.getByTestId(RINGING_PART.HALO, { includeHiddenElements: true });
      expect(halo.parent?.parent === time).toBe(true);
      // The foot: the main button first, then snooze's place and the quiet, at one gap.
      const foot = ancestor(mainButton(), (style) => style.gap === PIN.FOOT.gap);
      expect(styleOf(foot)).toMatchObject(PIN.FOOT);
      // A device's ScrollView grows by default, which would lift the foot off the bottom.
      expect(styleOf(screen.getByTestId(RINGING_PART.FOOT))).toMatchObject(PIN.FOOT_SCROLL);
      expect(within(column, time) && within(column, foot)).toBe(true);
      expect(hostNodesIn(column).indexOf(time)).toBeLessThan(hostNodesIn(column).indexOf(foot));
      const spans = await layOutHost(column, {
        width: PHONE.width,
        direction: AppDirection.RTL,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      expect(spans.content(column)).toEqual({
        left: PIN.GUTTER,
        width: PHONE.width - 2 * PIN.GUTTER,
      });
    });

    it("keeps the task, its answers and its paused sound through an unfold and a turn", async () => {
      const user = userEvent.setup();
      await setWindow(UPRIGHT);
      await renderWithTheme(<AlarmTriggeredScreen />);
      await user.press(mainButton());
      await user.press(screen.getByRole("button", { name: `${mockLabel.ANSWER} 0` }));
      await user.press(screen.getByRole("button", { name: `${mockLabel.ANSWER} 1` }));
      expect(screen.queryByTestId(PANE_PART.START)).toBeNull();

      await setWindow(TURNED);
      // The time comes back beside the task, which is the same run.
      expect(within(PANE_PART.START, heading())).toBe(true);
      const answered = screen.getByRole("button", { name: `${mockLabel.ANSWER} 2` });
      expect(within(PANE_PART.END, answered)).toBe(true);

      await setWindow(UPRIGHT);
      expect(screen.getByRole("button", { name: `${mockLabel.ANSWER} 2` })).toBeVisible();
      expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
      expect(mockMounts).toEqual({ shell: 1, screen: 1 });
      // Paused once for the task, never sounded again by a remount.
      expect(mockScreen.handleQuietStart).toHaveBeenCalledTimes(1);
      expect(mockScreen.handleQuietEnd).not.toHaveBeenCalled();
    });

    it("keeps the ringing screen through an unfold, announcing it once", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
      await setWindow(UPRIGHT);
      await renderWithTheme(<AlarmTriggeredScreen />);

      await setWindow(TURNED);
      await setWindow(UPRIGHT);

      expect(mockMounts.screen).toBe(1);
      expect(announce).toHaveBeenCalledTimes(1);
      announce.mockRestore();
    });

    it.each([AppDirection.LTR, AppDirection.RTL])(
      "puts the time at the reading start and Stop beside it, %s",
      async (direction) => {
        await setWindow(TURNED);
        await renderIn(TURNED.height);

        const spans = await layOutHost(screen.getByTestId(WINDOW_ID), {
          width: TURNED.width,
          direction,
          errata: YOGA_ERRATA.REACT_NATIVE,
        });
        const time = spans.span(heading());
        const stop = spans.span(mainButton());
        expect(within(PANE_PART.START, heading())).toBe(true);
        expect(within(PANE_PART.END, mainButton())).toBe(true);
        expect(direction === AppDirection.LTR ? time.left < stop.left : time.left > stop.left).toBe(
          true
        );
        expect(Math.min(time.left, stop.left)).toBeGreaterThanOrEqual(0);
        expect(Math.max(time.left + time.width, stop.left + stop.width)).toBeLessThanOrEqual(
          TURNED.width
        );
      }
    );

    describe("with room for a large ring", () => {
      const IPAD = WINDOWS.ipad13;
      const IPAD_TURNED = { width: IPAD.height, height: IPAD.width };
      const layOut = (window: { width: number; height: number }) =>
        layOutHostRows(screen.getByTestId(WINDOW_ID), {
          width: window.width,
          direction: AppDirection.RTL,
          errata: YOGA_ERRATA.REACT_NATIVE,
        });
      const halo = () => screen.getByTestId(RINGING_PART.HALO, { includeHiddenElements: true });

      it("stands an upright iPad in one column, its ring larger and its controls under it", async () => {
        await setWindow(IPAD);
        await renderIn(IPAD.height);

        expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
        const rows = await layOut(IPAD);
        expect(rows(halo()).height).toBeGreaterThan(RINGING_HALO.SIZE * 1.5);
        expect(rows(mainButton()).top).toBeGreaterThan(rows(heading()).top);
      });

      it("sets the controls level with the ring on an iPad turned", async () => {
        await setWindow(IPAD_TURNED);
        await renderIn(IPAD_TURNED.height);

        expect(within(PANE_PART.START, heading())).toBe(true);
        const rows = await layOut(IPAD_TURNED);
        const middle = (view: HostElement) => rows(view).top + rows(view).height / 2;
        const foot = screen.getByTestId(RINGING_PART.FOOT);
        // The ring stands in the middle of its pane's body.
        const [face] = screen.getAllByTestId(RINGING_PART.BODY);
        expect(Math.abs(middle(foot) - middle(face))).toBeLessThan(RINGING_HALO.SIZE / 4);
      });

      it("keeps the task and its answers through a turn", async () => {
        const user = userEvent.setup();
        await setWindow(IPAD);
        await renderWithTheme(<AlarmTriggeredScreen />);
        await user.press(mainButton());
        await user.press(screen.getByRole("button", { name: `${mockLabel.ANSWER} 0` }));
        expect(screen.queryByTestId(PANE_PART.START)).toBeNull();

        await setWindow(IPAD_TURNED);
        expect(within(PANE_PART.START, heading())).toBe(true);
        await setWindow(IPAD);
        expect(screen.getByRole("button", { name: `${mockLabel.ANSWER} 1` })).toBeVisible();
        expect(mockMounts).toEqual({ shell: 1, screen: 1 });
        expect(mockScreen.handleQuietStart).toHaveBeenCalledTimes(1);
        expect(mockScreen.handleQuietEnd).not.toHaveBeenCalled();
      });
    });

    // The window rows that matter: phones, the open foldables, the iPads, the short wide ones.
    const STOP_ROWS = WINDOW_ROWS.flatMap((row) =>
      [TextSize.DEFAULT, TextSize.MAX].map((textSize) => ({ ...row, textSize }))
    );

    it.each(STOP_ROWS)(
      "keeps the main button on screen in $name $orientation ($width x $height), text $textSize",
      async ({ width, height, textSize }) => {
        usePreferencesStore.setState({ textSize });
        await setWindow({ width, height });
        await renderIn(height);

        const rows = await layOutHostRows(screen.getByTestId(WINDOW_ID), {
          width,
          direction: AppDirection.RTL,
          errata: YOGA_ERRATA.REACT_NATIVE,
        });
        // Stop leads the foot, which is never pushed below the window.
        const stop = rows(mainButton());
        const foot = rows(screen.getByTestId(RINGING_PART.FOOT));
        expect(within(RINGING_PART.FOOT, mainButton())).toBe(true);
        expect(stop.top).toBeGreaterThanOrEqual(foot.top);
        expect(stop.top + stop.height).toBeLessThanOrEqual(foot.top + foot.height);
        expect(foot.top + foot.height).toBeLessThanOrEqual(height);
      }
    );

    it.each([WINDOWS.freeForm, WINDOWS.ipadShort, { width: 812, height: 375 }])(
      "keeps a snooze's Stop on screen at the largest text in $width x $height",
      async ({ width, height }) => {
        mockScreen.isSnoozed = true;
        mockScreen.snoozeEndTime = new Date(EVENING.getTime() + 5 * 60_000);
        mockScreen.snoozeTimeRemaining = 90;
        usePreferencesStore.setState({ textSize: TextSize.MAX });
        await setWindow({ width, height });
        await renderIn(height);

        const rows = await layOutHostRows(screen.getByTestId(WINDOW_ID), {
          width,
          direction: AppDirection.RTL,
          errata: YOGA_ERRATA.REACT_NATIVE,
        });
        const stop = rows(mainButton());
        const foot = rows(screen.getByTestId(RINGING_PART.FOOT));
        expect(within(RINGING_PART.FOOT, mainButton())).toBe(true);
        expect(stop.top + stop.height).toBeLessThanOrEqual(foot.top + foot.height);
        expect(foot.top + foot.height).toBeLessThanOrEqual(height);
      }
    );
  });
});

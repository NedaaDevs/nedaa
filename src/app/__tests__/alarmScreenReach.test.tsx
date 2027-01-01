import { act, screen, within } from "@testing-library/react-native";
import { View } from "react-native";
import * as ExpoAlarm from "expo-alarm";

import AlarmTriggeredScreen from "@/app/alarm";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { EMERGENCY_QUIET_MS } from "@/constants/EmergencyQuiet";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { WAKE_TASK_ID } from "@/constants/WakeTask";
import { ScheduledAlarmType } from "@/enums/alarm";
import { AppDirection, AppLocale, TextSize } from "@/enums/app";
import type { EmergencyQuietControl } from "@/hooks/useAlarmScreen";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useEmergencyQuietStore } from "@/stores/emergencyQuiet";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { quietControl } from "@/test-helpers/quietControl";
import type { HostElement } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHostRows, type Rows } from "@/test-helpers/yogaPlacement";
import type { WakeTask } from "@/types/alarm";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { NEW_QUIET_LEDGER } from "@/utils/emergencyQuiet";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-alarm", () => ({ ...jest.requireActual("expo-alarm") }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
const mockRoute = { alarmType: ScheduledAlarmType.JUMMAH, alarmId: "alarm-1" };
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockRoute,
  Stack: { Screen: () => null },
}));
// 18:10 on the device clock.
const mockEvening = new Date(2026, 8, 25, 18, 10);
jest.mock("@/hooks/useMinuteClock", () => ({ useMinuteClock: () => mockEvening }));

/** The sound hook's side; the controls are the real ones. */
const mockScreen = {
  isSnoozed: false,
  snoozeEndTime: null as Date | null,
  snoozeTimeRemaining: 0,
  tasks: [] as WakeTask[],
  emergency: quietControl(),
};
jest.mock("@/hooks/useAlarmScreen", () => ({
  useAlarmScreen: () => ({
    isSnoozed: mockScreen.isSnoozed,
    isDismissed: false,
    snoozeEndTime: mockScreen.snoozeEndTime,
    snoozeTimeRemaining: mockScreen.snoozeTimeRemaining,
    snoozeIsOpen: true,
    snoozeEnabled: true,
    snoozeMinutes: 5,
    remainingSnoozes: 2,
    tasks: mockScreen.tasks,
    handleChallengeComplete: jest.fn(),
    handlePlainStop: jest.fn(),
    handleClose: jest.fn(),
    handleStop: jest.fn(),
    handleSnooze: jest.fn(),
    handleQuietStart: jest.fn(),
    handleQuietEnd: jest.fn(),
    emergency: mockScreen.emergency,
  }),
}));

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

const MATH: WakeTask[] = [
  { id: WAKE_TASK_ID.MATH, difficulty: ExpoAlarm.CHALLENGE_DIFFICULTY.HARD, steps: 1 },
];

/** Each ringing state whose foot holds the most, as the screen draws it. */
const STATES: {
  name: string;
  tasks: WakeTask[];
  snoozed?: boolean;
  emergency: EmergencyQuietControl;
}[] = [
  { name: "ringing, no task", tasks: [], emergency: quietControl({ hasTask: false }) },
  { name: "ringing, a task", tasks: MATH, emergency: quietControl() },
  { name: "the quiet's confirm open", tasks: MATH, emergency: quietControl({ confirming: true }) },
  {
    name: "a quiet running",
    tasks: MATH,
    emergency: quietControl({ used: true, quietUntil: mockEvening.getTime() + EMERGENCY_QUIET_MS }),
  },
  { name: "snoozed", tasks: MATH, snoozed: true, emergency: quietControl({ snoozed: true }) },
];

/** Android's adjustResize takes the keyboard's height off the window. */
const KEYBOARD = WINDOWS.duoInner.height - WINDOWS.duoInnerKeyboard.height;

const SIZES = [
  { width: 1000, height: 500 },
  { width: 951, height: 669 },
  { width: 1194, height: 834 },
  { width: 834, height: 1210 },
  { width: 1032, height: 1376 },
  { width: 1376, height: 1032 },
  { width: 669, height: 951 },
  { width: 375, height: 667 },
];

const ROWS = STATES.flatMap((state) =>
  SIZES.flatMap((size) =>
    [0, KEYBOARD].map((keyboard) => ({
      ...state,
      width: size.width,
      height: size.height - keyboard,
      keyboard: keyboard > 0 ? "keyboard open" : "no keyboard",
    }))
  )
);

const WINDOW_ID = "window";

/** The nearest scroll the view sits in, if any. */
const scrollOf = (view: HostElement) => {
  for (let node: HostElement | null = view.parent; node; node = node.parent) {
    if (node.type === "RCTScrollView") return node;
  }
  return null;
};

const inside = (inner: Rows, outer: Rows) =>
  inner.top >= outer.top && inner.top + inner.height <= outer.top + outer.height;

describe("the ringing screen's controls at the largest text", () => {
  beforeAll(() => act(() => i18n.changeLanguage(AppLocale.AR)));
  afterAll(() => act(() => i18n.changeLanguage(AppLocale.EN)));
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({
      use24HourTime: false,
      useWesternNumerals: false,
      textSize: TextSize.MAX,
    });
    usePrayerTimesStore.setState({ todayTimings: DAY, tomorrowTimings: null });
    useEmergencyQuietStore.setState({ ledger: NEW_QUIET_LEDGER });
    jest.spyOn(ExpoAlarm, "getPendingChallenge").mockResolvedValue({
      alarmId: "alarm-1",
      alarmType: ScheduledAlarmType.JUMMAH,
      title: "",
      timestamp: 0,
    });
  });
  afterEach(() => setWindow(PHONE));

  it.each(ROWS)(
    "keeps Stop in sight and every control in reach: $name, $width x $height, $keyboard",
    async ({ tasks, snoozed, emergency, width, height }) => {
      mockScreen.tasks = tasks;
      mockScreen.emergency = emergency;
      mockScreen.isSnoozed = snoozed ?? false;
      mockScreen.snoozeEndTime = snoozed ? new Date(mockEvening.getTime() + 5 * 60_000) : null;
      mockScreen.snoozeTimeRemaining = snoozed ? 300 : 0;
      await setWindow({ width, height });
      await renderWithTheme(
        <View testID={WINDOW_ID} style={{ height }}>
          <AlarmTriggeredScreen />
        </View>
      );

      const rows = await layOutHostRows(screen.getByTestId(WINDOW_ID), {
        width,
        direction: AppDirection.RTL,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const window: Rows = { top: 0, height };
      // The time needs a scroll viewport even when the foot fills the window.
      for (const body of screen.getAllByTestId(RINGING_PART.BODY)) {
        for (const heading of within(body).queryAllByRole("header")) {
          const scroll = scrollOf(heading);
          expect(scroll).not.toBeNull();
          if (scroll) {
            expect(rows(scroll).height).toBeGreaterThan(0);
            expect(inside(rows(scroll), window)).toBe(true);
          }
        }
      }
      const controls = within(screen.getByTestId(RINGING_PART.FOOT)).getAllByRole("button");
      // Stop, or the task that leads to it, is the first control at the foot.
      const stop = controls[0];
      const stopScroll = scrollOf(stop);
      expect(inside(rows(stop), window)).toBe(true);
      if (stopScroll) expect(inside(rows(stop), rows(stopScroll))).toBe(true);
      // The rest are in sight, or in a scroll that is.
      controls.forEach((control) => {
        const scroll = scrollOf(control);
        const reach = scroll ? rows(scroll) : rows(control);
        expect(reach.height).toBeGreaterThan(0);
        expect(inside(reach, window)).toBe(true);
      });
    }
  );
});

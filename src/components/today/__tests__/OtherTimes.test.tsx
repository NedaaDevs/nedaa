import { PRAYER_TIMES_PRESET } from "@/constants/Screenshot";
import { StyleSheet } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";
import { PermissionStatus } from "expo-notifications";

import config from "../../../../tamagui.config";
import { OtherTimes } from "@/components/today/OtherTimes";
import { DISCLOSURE_PART } from "@/components/ui/disclosure";
import {
  OTHER_TIME_LABEL_KEY,
  OTHER_TIMING,
  PRAYER_ID,
  TODAY_NIGHT_TIMES,
} from "@/constants/Prayer";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { getPreset } from "@/screenshot-mode/presets";
import { RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { renderWithTheme } from "@/test-helpers/theme";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { formatPrayerTime } from "@/utils/date";
import { todayOtherTimes } from "@/utils/todayOtherTimes";
import { otherTimingTime } from "@/utils/otherTimingCalculations";
import { useNotificationStore } from "@/stores/notification";
import { checkPermissions, requestNotificationPermission } from "@/utils/notifications";
import { controlProblems } from "@/test-helpers/controls";
import { fontSizeOf } from "@/test-helpers/text";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
// Every day is in Ramadan, so the clock alone decides the closed row.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: {
    fromTimestamp: () => ({ year: 1448, month: 9, day: 14 }),
    addDays: (date: object) => date,
  },
}));
jest.mock("@/utils/notifications", () => ({
  cancelAllScheduledNotifications: jest.fn(),
  checkPermissions: jest.fn(),
  requestNotificationPermission: jest.fn(),
}));
jest.mock("@/utils/notificationScheduler", () => ({
  scheduleAllNotifications: jest.fn(() => Promise.resolve({ success: true, scheduledCount: 0 })),
  shouldReschedule: jest.fn(() => false),
}));
jest.mock("@/utils/customSoundManager", () => ({ buildUsedSoundsSet: jest.fn(() => new Set()) }));
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    flush: jest.fn(),
    getSettings: jest.fn(() => Promise.resolve(null)),
    getRemainingCount: jest.fn(() => Promise.resolve(0)),
  },
}));

const OTHER = {
  [OTHER_TIMING.SUNRISE]: "2026-09-23T05:50:00.000Z",
  [OTHER_TIMING.SUNSET]: "2026-09-23T18:05:00.000Z",
  [OTHER_TIMING.IMSAK]: "2026-09-23T04:20:00.000Z",
  [OTHER_TIMING.MIDNIGHT]: "2026-09-23T23:57:00.000Z",
  [OTHER_TIMING.FIRST_THIRD]: "2026-09-23T22:00:00.000Z",
  [OTHER_TIMING.LAST_THIRD]: "2026-09-24T01:55:00.000Z",
};
const DAY: DayPrayerTimes = {
  date: 20260923,
  timezone: "UTC",
  timings: {
    [PRAYER_ID.FAJR]: "2026-09-23T04:30:00.000Z",
    [PRAYER_ID.DHUHR]: "2026-09-23T12:00:00.000Z",
    [PRAYER_ID.ASR]: "2026-09-23T15:20:00.000Z",
    // Set apart from sunset, so the list keeps sunset.
    [PRAYER_ID.MAGHRIB]: "2026-09-23T18:08:00.000Z",
    [PRAYER_ID.ISHA]: "2026-09-23T19:25:00.000Z",
  },
  otherTimings: OTHER as DayPrayerTimes["otherTimings"],
};

const permissionIs = (status: PermissionStatus) =>
  jest.mocked(checkPermissions).mockResolvedValue({ status } as never);

// Renders, then lets the permission read land.
const show = async () => {
  await renderWithTheme(<OtherTimes />);
  await act(async () => {});
};

const openRow = () =>
  screen.getByRole("button", { name: new RegExp(`^${i18n.t("otherTimings.title")}`) });

describe("OtherTimes", () => {
  beforeEach(() => {
    // Plain rows unless a test allows notifications.
    permissionIs(PermissionStatus.DENIED);
    jest.useFakeTimers({ now: new Date("2026-09-23T14:02:00.000Z") });
    useAppStore.setState({ locale: AppLocale.EN });
    usePreferencesStore.setState({ use24HourTime: false, useWesternNumerals: true });
    usePrayerTimesStore.setState({
      yesterdayTimings: null,
      todayTimings: DAY,
      tomorrowTimings: null,
    });
  });
  afterEach(() => jest.useRealTimers());

  it("stands open for a shot whose preset asks, once the shot settles", async () => {
    await renderWithTheme(<OtherTimes />);
    expect(openRow().props.accessibilityState).toMatchObject({ expanded: false });

    const seed = PRAYER_TIMES_PRESET.ISTANBUL_DHUHR_OTHER_TIMES;
    await act(() =>
      useScreenshotStore.getState().setShot({
        screen: "prayer-times",
        locale: AppLocale.EN,
        seed,
        payload: getPreset("prayer-times", seed) ?? {},
      })
    );

    expect(openRow().props.accessibilityState).toMatchObject({ expanded: true });
    useScreenshotStore.getState().reset();
  });

  it("opens to the day's other times, each with its time", async () => {
    await show();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    await user.press(openRow());

    for (const name of todayOtherTimes(DAY)) {
      const time = formatPrayerTime(OTHER[name], "UTC", {
        locale: AppLocale.EN,
        use24HourTime: false,
      });
      expect(screen.getByLabelText(`${i18n.t(OTHER_TIME_LABEL_KEY[name])}, ${time}`)).toBeTruthy();
    }
  });

  it("sets the summary and every time at reading size", async () => {
    await show();

    expect(screen.getByText(i18n.t("otherTimings.title"))).toHaveStyle({
      fontSize: fontSizeOf("md"),
    });
    for (const name of todayOtherTimes(DAY)) {
      const time = formatPrayerTime(OTHER[name], "UTC", {
        locale: AppLocale.EN,
        use24HourTime: false,
      });
      for (const text of [i18n.t(OTHER_TIME_LABEL_KEY[name]), time]) {
        expect(screen.getByText(text, { includeHiddenElements: true })).toHaveStyle({
          fontSize: fontSizeOf("md"),
        });
      }
    }
  });

  // Arabic speech rewrites clock digits, so labels speak the time in words.
  it("speaks an evening time as evening in Arabic", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ useWesternNumerals: false });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await show();
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(openRow());

      const sunset = i18n.t(OTHER_TIME_LABEL_KEY[OTHER_TIMING.SUNSET]);
      const label = i18n.t("a11y.join", { first: sunset, second: "السادسة و٥ دقائق مساءً" });
      expect(screen.getByLabelText(label, { includeHiddenElements: true })).toBeTruthy();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  // Asr ends at sunset, so a sunset before six reads as evening.
  it("speaks a sunset before six as evening in Arabic", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ useWesternNumerals: false });
    jest.setSystemTime(new Date(riyadhAt("12:00")));
    usePrayerTimesStore.setState({
      todayTimings: {
        ...RIYADH_DAY,
        timings: { ...RIYADH_DAY.timings, [PRAYER_ID.MAGHRIB]: riyadhAt("17:43") },
      },
    });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await show();
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(openRow());

      const sunset = i18n.t(OTHER_TIME_LABEL_KEY[OTHER_TIMING.SUNSET]);
      const label = i18n.t("a11y.join", { first: sunset, second: "الخامسة و٤٠ دقيقة مساءً" });
      expect(screen.getByLabelText(label, { includeHiddenElements: true })).toBeTruthy();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  // A long name at a large text size wraps and the row grows.
  it("lets a long name wrap, never truncating", async () => {
    await show();

    for (const name of todayOtherTimes(DAY)) {
      expect(
        screen.getByText(i18n.t(OTHER_TIME_LABEL_KEY[name]), { includeHiddenElements: true }).props
          .numberOfLines
      ).toBeUndefined();
    }
  });

  it("shows sunrise on the closed row, said with the title", async () => {
    await show();
    const sunrise = formatPrayerTime(OTHER[OTHER_TIMING.SUNRISE], "UTC", {
      locale: AppLocale.EN,
      use24HourTime: false,
    });

    expect(screen.getByText(sunrise)).toBeOnTheScreen();
    expect(screen.getByText(i18n.t("otherTimings.sunrise"))).toBeOnTheScreen();
    expect(openRow().props.accessibilityLabel).toContain(i18n.t("otherTimings.sunrise"));
  });

  it("shows the coming Imsak on the closed row on a Ramadan night", async () => {
    const tomorrowImsak = "2026-09-24T04:21:00.000Z";
    usePrayerTimesStore.setState({
      tomorrowTimings: {
        ...DAY,
        date: 20260924,
        timings: { ...DAY.timings, [PRAYER_ID.FAJR]: "2026-09-24T04:31:00.000Z" },
        otherTimings: { ...DAY.otherTimings, [OTHER_TIMING.IMSAK]: tomorrowImsak },
      },
    });
    jest.setSystemTime(new Date("2026-09-23T21:00:00.000Z"));
    await show();
    const imsak = formatPrayerTime(tomorrowImsak, "UTC", {
      locale: AppLocale.EN,
      use24HourTime: false,
    });

    expect(screen.getByText(imsak)).toBeOnTheScreen();
    expect(openRow().props.accessibilityLabel).toContain(
      i18n.t(OTHER_TIME_LABEL_KEY[OTHER_TIMING.IMSAK])
    );
    expect(openRow().props.accessibilityLabel).not.toContain(i18n.t("otherTimings.sunrise"));
  });

  // A trip across zones: the next day's Imsak reads on that day's clock.
  it("shows the coming Imsak in the next day's own zone", async () => {
    const tomorrowImsak = "2026-09-24T04:21:00.000Z";
    usePrayerTimesStore.setState({
      tomorrowTimings: {
        ...DAY,
        date: 20260924,
        timezone: "Asia/Dubai",
        timings: { ...DAY.timings, [PRAYER_ID.FAJR]: "2026-09-24T04:31:00.000Z" },
        otherTimings: { ...DAY.otherTimings, [OTHER_TIMING.IMSAK]: tomorrowImsak },
      },
    });
    jest.setSystemTime(new Date("2026-09-23T21:00:00.000Z"));
    await show();
    const face = (timezone: string) =>
      formatPrayerTime(tomorrowImsak, timezone, { locale: AppLocale.EN, use24HourTime: false });

    expect(screen.getByText(face("Asia/Dubai"))).toBeOnTheScreen();
    expect(screen.queryByText(face("UTC"))).toBeNull();
  });

  // One value, one meaning: the open list never shows a past Imsak beside a coming one.
  it("lists the same coming Imsak as the closed row on a Ramadan night", async () => {
    const tomorrowImsak = "2026-09-24T04:21:00.000Z";
    usePrayerTimesStore.setState({
      tomorrowTimings: {
        ...DAY,
        date: 20260924,
        timings: { ...DAY.timings, [PRAYER_ID.FAJR]: "2026-09-24T04:31:00.000Z" },
        otherTimings: { ...DAY.otherTimings, [OTHER_TIMING.IMSAK]: tomorrowImsak },
      },
    });
    jest.setSystemTime(new Date("2026-09-23T21:00:00.000Z"));
    await show();
    await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(openRow());
    const face = (iso: string) =>
      formatPrayerTime(iso, "UTC", { locale: AppLocale.EN, use24HourTime: false });

    expect(screen.queryByText(face(DAY.otherTimings[OTHER_TIMING.IMSAK]))).toBeNull();
    expect(screen.getAllByText(face(tomorrowImsak)).length).toBeGreaterThan(0);
  });

  it("lists sunset, then the night in the order it comes", async () => {
    await show();
    await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(openRow());

    const labels = [OTHER_TIMING.SUNSET, ...TODAY_NIGHT_TIMES].map((name) =>
      i18n.t(OTHER_TIME_LABEL_KEY[name])
    );
    const shown = screen
      .getAllByText(new RegExp(labels.join("|")))
      .map((node) => node.props.children as string);
    expect(shown).toEqual(labels);
  });

  it("leaves sunset out when it falls in Maghrib's minute", async () => {
    usePrayerTimesStore.setState({
      todayTimings: {
        ...DAY,
        timings: { ...DAY.timings, [PRAYER_ID.MAGHRIB]: OTHER[OTHER_TIMING.SUNSET] },
      },
    });
    await show();

    expect(
      screen.queryByText(i18n.t(OTHER_TIME_LABEL_KEY[OTHER_TIMING.SUNSET]), {
        includeHiddenElements: true,
      })
    ).toBeNull();
  });

  // A secondary door at the quiet level: muted summary, no rule above or below.
  it("sits quiet, with a muted summary and no rule", async () => {
    await show();

    expect(screen.getByText(i18n.t("otherTimings.title"))).toHaveStyle({
      color: config.themes.light.mutedSky.val,
    });
    const root = StyleSheet.flatten(screen.getByTestId(DISCLOSURE_PART.ROOT).props.style);
    expect(root.borderBottomWidth).toBeUndefined();
    expect(root.borderTopWidth).toBeUndefined();
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await show();

    expect(controlProblems()).toEqual([]);
  });

  describe("without notifications", () => {
    it("keeps every time, with one note and no switch", async () => {
      await show();
      await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(openRow());

      expect(screen.getByText(i18n.t("otherTimes.permission.denied"))).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: i18n.t("notification.permission.openSettings") })
      ).toBeOnTheScreen();
      expect(screen.queryAllByRole("switch")).toHaveLength(0);
      expect(screen.getByText(i18n.t("notification.otherTiming.ishraq.label"))).toBeOnTheScreen();
    });

    it("offers the phone's prompt before it has asked", async () => {
      permissionIs(PermissionStatus.UNDETERMINED);
      await show();
      await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(openRow());

      expect(screen.getByText(i18n.t("otherTimes.permission.notAsked"))).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: i18n.t("alerts.permission.allow") })
      ).toBeOnTheScreen();
    });

    it("keeps a booking that fails after the prompt from escaping the press", async () => {
      permissionIs(PermissionStatus.UNDETERMINED);
      jest
        .mocked(requestNotificationPermission)
        .mockResolvedValueOnce({ status: PermissionStatus.GRANTED } as never);
      const booking = useNotificationStore.getState().requestReschedule;
      const requestReschedule = jest.fn().mockRejectedValue(new Error("permission reread"));
      useNotificationStore.setState({ requestReschedule });
      const unhandled = jest.fn();
      process.on("unhandledRejection", unhandled);
      await show();
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(openRow());

      await user.press(screen.getByRole("button", { name: i18n.t("alerts.permission.allow") }));
      jest.useRealTimers();
      await new Promise((resolve) => setTimeout(resolve, 10));
      process.off("unhandledRejection", unhandled);
      useNotificationStore.setState({ requestReschedule: booking });

      expect(requestReschedule).toHaveBeenCalled();
      expect(unhandled).not.toHaveBeenCalled();
    });
  });

  describe("reminders", () => {
    const INITIAL = useNotificationStore.getState();
    const reminderSwitch = (labelKey: string) =>
      screen.getByRole("switch", {
        name: new RegExp(`^${i18n.t("a11y.otherTimes.reminder", { name: i18n.t(labelKey) })}`),
      });
    const ishraqKey = "notification.otherTiming.ishraq.label";

    beforeEach(() => {
      permissionIs(PermissionStatus.GRANTED);
      useNotificationStore.setState({
        otherTimingNotifications: INITIAL.otherTimingNotifications,
        duhaTime: { hour: 8, minute: 30 },
      });
    });

    const open = async () => {
      await show();
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(openRow());
      return user;
    };

    it("puts a switch on each time that can remind, and none on sunset", async () => {
      await open();

      const switches = screen.getAllByRole("switch");
      expect(switches).toHaveLength(6);
      expect(
        screen.getByLabelText(new RegExp(`^${i18n.t(OTHER_TIME_LABEL_KEY[OTHER_TIMING.SUNSET])}, `))
      ).toBeOnTheScreen();
    });

    it("shows Ishraq a quarter hour after sunrise, as the reminder is booked", async () => {
      await open();
      const ishraq = otherTimingTime(OTHER_TIMING.ISHRAQ, DAY)!;
      const shown = formatPrayerTime(ishraq.toISOString(), "UTC", {
        locale: AppLocale.EN,
        use24HourTime: false,
      });

      expect(reminderSwitch(ishraqKey).props.accessibilityLabel).toContain(shown);
      expect(reminderSwitch(ishraqKey).props.accessibilityHint).toBe(
        i18n.t("a11y.otherTimes.reminderHint")
      );
    });

    it("writes a reminder at once", async () => {
      const user = await open();

      await user.press(reminderSwitch(ishraqKey));

      expect(useNotificationStore.getState().otherTimingNotifications.ishraq).toBe(
        !INITIAL.otherTimingNotifications.ishraq
      );
    });

    describe("Duha's time", () => {
      // The hours are the device's, as the scheduler sets them.
      const ishraqHour = () => otherTimingTime(OTHER_TIMING.ISHRAQ, DAY)!.getHours();
      const minute = (count: number) =>
        screen.getByRole("radio", { name: i18n.t("a11y.otherTiming.duhaMinute", { count }) });

      beforeEach(() =>
        useNotificationStore.setState({
          otherTimingNotifications: { ...INITIAL.otherTimingNotifications, duha: true },
          duhaTime: { hour: ishraqHour() + 1, minute: 30 },
        })
      );

      it("opens with its hour and minute, and writes a picked minute", async () => {
        const user = await open();

        await user.press(minute(45));

        expect(useNotificationStore.getState().duhaTime).toEqual({
          hour: ishraqHour() + 1,
          minute: 45,
        });
      });

      it("takes the first minute that fits when a picked hour starts past the kept one", async () => {
        useNotificationStore.setState({ duhaTime: { hour: ishraqHour() + 1, minute: 0 } });
        const user = await open();

        // Ishraq's own hour: on the hour falls before Ishraq.
        await user.press(screen.getAllByRole("radio")[0]);

        expect(useNotificationStore.getState().duhaTime).toEqual({
          hour: ishraqHour(),
          minute: 15,
        });
      });

      // Ishraq falls past the hour, so its hour keeps a later minute.
      it("holds still a time outside Ishraq to Dhuhr", async () => {
        useNotificationStore.setState({ duhaTime: { hour: ishraqHour(), minute: 0 } });
        await open();

        expect(minute(0)).toHaveProp(
          "accessibilityState",
          expect.objectContaining({ disabled: true })
        );
        expect(minute(45)).toHaveProp(
          "accessibilityState",
          expect.objectContaining({ disabled: false })
        );
        expect(screen.getAllByRole("radio")[0]).toHaveProp(
          "accessibilityState",
          expect.objectContaining({ disabled: false, selected: true })
        );
      });
    });
  });
});

import { Platform } from "react-native";
import { act, renderHook, screen, userEvent, waitFor } from "@testing-library/react-native";
import { Theme } from "tamagui";

import ActiveAlarmBanner, { ACTIVE_ALARM_BANNER_PART } from "@/components/ActiveAlarmBanner";
import { ACTIVE_ALARM_SOURCE } from "@/constants/Alarm";
import { useClockTime } from "@/hooks/useClockTime";
import { ScheduledAlarmType } from "@/enums/alarm";
import { AppMode, PlatformType } from "@/enums/app";
import { LIST_ROW_PART } from "@/components/ui/list-row";
import { NEDAA_DARK, NEDAA_LIGHT } from "@/constants/Palette";
import { openAlarmOnRequest } from "@/hooks/useAlarmDeepLink";
import i18n from "@/localization/i18n";
import { useAlarmStore, type ScheduledAlarm } from "@/stores/alarm";
import { useAlarmStreakStore } from "@/stores/alarmStreak";
import { resetNativeLog } from "@/test-helpers/expoAlarmLog";
import { layOut } from "@/test-helpers/layout";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { renderWithTheme } from "@/test-helpers/theme";
import type { ActiveAlarmInfo } from "@/utils/activeAlarmDetector";
import { isolateName } from "@/utils/digits";
import { alarmLog } from "@/utils/alarmReport";
import { toLocalDateISO } from "@/utils/streak";
import { generateDeterministicUUID, getQuietKey } from "@/utils/alarmId";
import { deviceTimeZone } from "@/utils/date";

const ALARM_ID = "11111111-1111-4111-8111-111111111111";
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

let mockActive: ActiveAlarmInfo | null = {
  alarmId: ALARM_ID,
  alarmType: ScheduledAlarmType.FAJR,
  title: ScheduledAlarmType.FAJR,
  source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE,
};
const RINGING: ActiveAlarmInfo = { ...mockActive! };
let mockSnoozed: ScheduledAlarm | null = null;
let mockCheckFails = false;

jest.mock("expo-alarm", () => jest.requireActual("@/test-helpers/expoAlarmLog").expoAlarmLogModule);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));
jest.mock("@/utils/activeAlarmDetector", () => ({
  detectActiveAlarm: () =>
    mockCheckFails ? Promise.reject(new Error("native read failed")) : Promise.resolve(mockActive),
  detectSnoozedAlarm: () => Promise.resolve(mockSnoozed),
}));
jest.mock("@/hooks/useAlarmDeepLink", () => ({ openAlarmOnRequest: jest.fn() }));

const t = i18n.t.bind(i18n);
const label = () => t("a11y.join", { first: t("alarm.banner.ringing"), second: RINGING.title });
const pressBanner = async () =>
  userEvent.press(await screen.findByRole("button", { name: label() }));

beforeEach(() => {
  mockActive = RINGING;
  mockSnoozed = null;
  mockCheckFails = false;
  jest.mocked(openAlarmOnRequest).mockClear();
  resetNativeLog();
  resetMemoryKv();
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  useAlarmStore.setState({
    scheduledAlarms: {
      [ALARM_ID]: {
        alarmId: ALARM_ID,
        alarmType: ScheduledAlarmType.FAJR,
        title: ScheduledAlarmType.FAJR,
        triggerTime: Date.now() - 5 * MINUTE,
        liveActivityId: null,
        snoozeCount: 0,
      },
    },
  });
  useAlarmStreakStore.setState({
    streak: 3,
    bestStreak: 3,
    lastSuccessDate: toLocalDateISO(Date.now() - DAY),
    lastHeldDate: null,
  });
});

describe("ActiveAlarmBanner", () => {
  it.each([PlatformType.ANDROID, PlatformType.IOS])(
    "opens the alarm screen on %s and leaves the alarm ringing",
    async (os) => {
      jest.replaceProperty(Platform, "OS", os);
      await renderWithTheme(<ActiveAlarmBanner />);

      await pressBanner();

      expect(openAlarmOnRequest).toHaveBeenCalledWith(ALARM_ID, ScheduledAlarmType.FAJR);
      expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeDefined();
      expect(useAlarmStreakStore.getState().lastHeldDate).toBeNull();
      expect(useAlarmStreakStore.getState().streak).toBe(3);
    }
  );

  it("names the alarm for a screen reader and says what a tap does", async () => {
    await renderWithTheme(<ActiveAlarmBanner />);

    const banner = await screen.findByRole("button", { name: label() });
    expect(banner.props).toMatchObject({ accessibilityHint: t("a11y.alarm.banner.hint") });
    expect(screen.getByText(t("alarm.banner.ringing"))).toBeTruthy();
    expect(screen.getByText(RINGING.title)).toBeTruthy();
  });
  it.each([
    [AppMode.LIGHT, NEDAA_LIGHT],
    [AppMode.DARK, NEDAA_DARK],
  ] as const)("sits on a glass card in the %s theme", async (mode, palette) => {
    await renderWithTheme(
      <Theme name={mode}>
        <ActiveAlarmBanner />
      </Theme>
    );

    const banner = await screen.findByRole("button", { name: label() });
    expect(banner).toHaveStyle({ backgroundColor: palette.surfaceGlass.hex });
    expect(screen.getByText(t("alarm.banner.ringing"))).toHaveStyle({
      color: palette.fg.hex,
    });
    expect(screen.getByText(RINGING.title)).toHaveStyle({
      color: palette.muted.hex,
    });
    expect(screen.getByTestId(LIST_ROW_PART.CHEVRON)).toBeVisible();
  });

  it("says when an alarm under an emergency quiet rings again", async () => {
    const ringsAt = new Date(Date.now() + 4 * MINUTE);
    const quietId = generateDeterministicUUID(getQuietKey(ScheduledAlarmType.FAJR, ringsAt));
    mockActive = { ...RINGING, alarmId: quietId, source: ACTIVE_ALARM_SOURCE.QUIET };
    useAlarmStore.setState({
      scheduledAlarms: {
        [quietId]: {
          alarmId: quietId,
          alarmType: ScheduledAlarmType.FAJR,
          title: ScheduledAlarmType.FAJR,
          triggerTime: ringsAt.getTime(),
          liveActivityId: null,
          snoozeCount: 0,
          quietUsed: true,
        },
      },
    });
    const { result } = await renderHook(() => useClockTime());
    const time = result.current(ringsAt, deviceTimeZone());
    await renderWithTheme(<ActiveAlarmBanner />);

    const banner = await screen.findByRole("button", {
      name: t("a11y.join", {
        first: t("alarm.banner.quiet"),
        second: t("alarm.banner.ringsAgain", { time: time.spoken }),
      }),
    });
    expect(screen.getByText(t("alarm.banner.ringsAgain", { time: time.shown }))).toBeTruthy();
    expect(screen.queryByText(t("alarm.banner.ringing"))).not.toBeOnTheScreen();

    await userEvent.press(banner);
    expect(openAlarmOnRequest).toHaveBeenCalledWith(quietId, ScheduledAlarmType.FAJR);
  });

  it("says the alarm rings once its emergency quiet ends", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    const ringsAt = new Date(Date.now() + MINUTE);
    const quietId = generateDeterministicUUID(getQuietKey(ScheduledAlarmType.FAJR, ringsAt));
    mockActive = { ...RINGING, alarmId: quietId, source: ACTIVE_ALARM_SOURCE.QUIET };
    useAlarmStore.setState({
      scheduledAlarms: {
        [quietId]: {
          alarmId: quietId,
          alarmType: ScheduledAlarmType.FAJR,
          title: ScheduledAlarmType.FAJR,
          triggerTime: ringsAt.getTime(),
          liveActivityId: null,
          snoozeCount: 0,
          quietUsed: true,
        },
      },
    });
    try {
      await renderWithTheme(<ActiveAlarmBanner />);
      expect(await screen.findByText(t("alarm.banner.quiet"))).toBeTruthy();

      await act(() => jest.advanceTimersByTime(MINUTE));
      expect(screen.getByText(t("alarm.banner.ringing"))).toBeTruthy();
      expect(screen.queryByText(t("alarm.banner.quiet"))).not.toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  // TalkBack gets no focus move when the row's text changes, so the flip is spoken.
  it("speaks that the alarm rings again when its emergency quiet ends", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    const ringsAt = new Date(Date.now() + MINUTE);
    const quietId = generateDeterministicUUID(getQuietKey(ScheduledAlarmType.FAJR, ringsAt));
    mockActive = { ...RINGING, alarmId: quietId, source: ACTIVE_ALARM_SOURCE.QUIET };
    useAlarmStore.setState({
      scheduledAlarms: {
        [quietId]: {
          alarmId: quietId,
          alarmType: ScheduledAlarmType.FAJR,
          title: ScheduledAlarmType.FAJR,
          triggerTime: ringsAt.getTime(),
          liveActivityId: null,
          snoozeCount: 0,
          quietUsed: true,
        },
      },
    });
    try {
      await renderWithTheme(<ActiveAlarmBanner />);
      await screen.findByText(t("alarm.banner.quiet"));
      const region = screen.getByTestId(ACTIVE_ALARM_BANNER_PART.STATUS);
      await layOut(region);
      expect(region).toHaveProp("accessibilityLabel", "");

      await act(() => jest.advanceTimersByTime(MINUTE));

      expect(screen.getByTestId(ACTIVE_ALARM_BANNER_PART.STATUS)).toBe(region);
      expect(region).toHaveProp("accessibilityLabel", t("alarm.banner.ringing"));
    } finally {
      jest.useRealTimers();
    }
  });

  it("says nothing for an alarm that is already ringing when Today opens", async () => {
    await renderWithTheme(<ActiveAlarmBanner />);
    await screen.findByText(t("alarm.banner.ringing"));
    const region = screen.getByTestId(ACTIVE_ALARM_BANNER_PART.STATUS);
    await layOut(region);

    expect(region).toHaveProp("accessibilityLabel", "");
  });
});

describe("a snoozed alarm", () => {
  const snoozedFajr = (ringsAt: Date): ScheduledAlarm => ({
    alarmId: ALARM_ID,
    alarmType: ScheduledAlarmType.FAJR,
    title: "Fajr (snoozed 1x)",
    baseTitle: "Fajr",
    triggerTime: ringsAt.getTime(),
    liveActivityId: null,
    snoozeCount: 1,
  });
  const statusAt = async (ringsAt: Date) => {
    const { result } = await renderHook(() => useClockTime());
    const time = result.current(ringsAt, deviceTimeZone());
    return {
      // The name keeps its own script's direction beside the time.
      shown: t("alarm.banner.snoozedStatus", {
        name: isolateName("Fajr"),
        when: t("alarm.banner.ringsAgain", { time: time.shown }),
      }),
      // Read as words: the dot is not spoken.
      spoken: t("a11y.join", {
        first: "Fajr",
        second: t("alarm.banner.ringsAgain", { time: time.spoken }),
      }),
    };
  };

  it("says which alarm is snoozed and when it rings again, as one statement", async () => {
    const ringsAt = new Date(Date.now() + 5 * MINUTE);
    mockActive = null;
    mockSnoozed = snoozedFajr(ringsAt);
    const status = await statusAt(ringsAt);
    await renderWithTheme(<ActiveAlarmBanner />);

    expect(await screen.findByText(t("alarm.banner.snoozed"))).toBeTruthy();
    expect(screen.getByText(status.shown)).toBeTruthy();
    expect(
      screen.getByLabelText(
        t("a11y.join", { first: t("alarm.banner.snoozed"), second: status.spoken })
      )
    ).toBeTruthy();
  });

  it("has nothing to press before the alarm rings", async () => {
    mockActive = null;
    mockSnoozed = snoozedFajr(new Date(Date.now() + 5 * MINUTE));
    await renderWithTheme(<ActiveAlarmBanner />);
    await screen.findByText(t("alarm.banner.snoozed"));

    expect(screen.queryByRole("button")).not.toBeOnTheScreen();
    expect(screen.queryByTestId(LIST_ROW_PART.CHEVRON)).not.toBeOnTheScreen();
  });

  it("shows a ringing alarm over a snoozed one", async () => {
    mockSnoozed = snoozedFajr(new Date(Date.now() + 5 * MINUTE));
    await renderWithTheme(<ActiveAlarmBanner />);

    expect(await screen.findByText(t("alarm.banner.ringing"))).toBeTruthy();
    expect(screen.queryByText(t("alarm.banner.snoozed"))).not.toBeOnTheScreen();
  });

  it("turns to ringing, and says so, when the snooze ends", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    const ringsAt = new Date(Date.now() + MINUTE);
    mockActive = null;
    mockSnoozed = snoozedFajr(ringsAt);
    try {
      await renderWithTheme(<ActiveAlarmBanner />);
      await screen.findByText(t("alarm.banner.snoozed"));
      const region = screen.getByTestId(ACTIVE_ALARM_BANNER_PART.STATUS);
      await layOut(region);

      mockActive = RINGING;
      mockSnoozed = null;
      await act(() => jest.advanceTimersByTime(MINUTE));

      expect(screen.getByText(t("alarm.banner.ringing"))).toBeTruthy();
      expect(screen.queryByText(t("alarm.banner.snoozed"))).not.toBeOnTheScreen();
      expect(screen.getByTestId(ACTIVE_ALARM_BANNER_PART.STATUS)).toHaveProp(
        "accessibilityLabel",
        t("alarm.banner.ringing")
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("goes when the snooze is cancelled from the alarm", async () => {
    mockActive = null;
    mockSnoozed = snoozedFajr(new Date(Date.now() + 5 * MINUTE));
    await renderWithTheme(<ActiveAlarmBanner />);
    await screen.findByText(t("alarm.banner.snoozed"));

    mockSnoozed = null;
    await act(() => useAlarmStore.setState({ scheduledAlarms: {} }));

    await waitFor(() =>
      expect(screen.queryByText(t("alarm.banner.snoozed"))).not.toBeOnTheScreen()
    );
  });

  it("shows nothing and logs it when a native read fails", async () => {
    mockActive = null;
    mockSnoozed = snoozedFajr(new Date(Date.now() + 5 * MINUTE));
    await renderWithTheme(<ActiveAlarmBanner />);
    await screen.findByText(t("alarm.banner.snoozed"));

    mockCheckFails = true;
    await act(() => useAlarmStore.setState({ scheduledAlarms: {} }));

    await waitFor(() =>
      expect(screen.queryByText(t("alarm.banner.snoozed"))).not.toBeOnTheScreen()
    );
    expect(alarmLog.w).toHaveBeenCalledWith(
      "Banner",
      expect.stringContaining("native read failed")
    );
  });
});

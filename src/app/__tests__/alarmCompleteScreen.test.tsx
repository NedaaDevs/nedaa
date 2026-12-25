import { act, screen, userEvent, within } from "@testing-library/react-native";
import { View } from "react-native";
import { router } from "expo-router";

import AlarmCompleteScreen from "@/app/alarm-complete";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BRIGHTNESS, RINGING_GROUND } from "@/constants/Palette";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { ScheduledAlarmType } from "@/enums/alarm";
import { AppDirection, AppLocale, AppMode, TextSize } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAlarmStreakStore } from "@/stores/alarmStreak";
import { useAppStore } from "@/stores/app";
import { useDebugModeStore } from "@/stores/debugMode";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { prayerMomentParam } from "@/utils/alarmRinging";
import { MIN_TARGET, controlProblems } from "@/test-helpers/controls";
import { hostNodesIn, styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHostRows } from "@/test-helpers/yogaPlacement";
import type { DayPrayerTimes } from "@/types/prayerTimes";

const mockParams: { alarmType?: string; alarmId?: string; prayerMoment?: string } = {};
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => true,
  router: { replace: jest.fn() },
  Stack: { Screen: () => null },
}));
// After Fajr, and before sunrise.
const mockNow = new Date("2026-09-25T04:40:00.000Z");
jest.mock("@/hooks/useMinuteClock", () => ({ useMinuteClock: () => mockNow }));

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

const t = i18n.t.bind(i18n);
const DHIKR = {
  [ScheduledAlarmType.FAJR]: /اللهم بك أصبحنا/,
  [ScheduledAlarmType.JUMMAH]: /صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا/,
};
const ANY_DHIKR = /اللهم بك أصبحنا|صَلِّ وَسَلِّمْ/;
const STREAK = 12;
const ALL_TYPES = Object.values(ScheduledAlarmType);
const WINDOW_ID = "window";
/** The shortest phones, and a phone turned. */
const SHORT_WINDOWS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 667, height: 375 },
];

describe.each([AppLocale.EN, AppLocale.AR])("AlarmCompleteScreen in %s", (locale) => {
  beforeAll(() => act(() => i18n.changeLanguage(locale)));
  afterAll(() => act(() => i18n.changeLanguage(AppLocale.EN)));
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(mockNow.getTime());
    mockParams.alarmType = ScheduledAlarmType.FAJR;
    delete mockParams.alarmId;
    delete mockParams.prayerMoment;
    useAppStore.setState({ locale });
    usePreferencesStore.setState({ use24HourTime: true, useWesternNumerals: true });
    usePrayerTimesStore.setState({ todayTimings: DAY, tomorrowTimings: null });
    // The state in which a streak row would draw, share button included.
    useAlarmStreakStore.setState({ streak: STREAK });
    useDebugModeStore.setState({ isEnabled: true });
  });
  afterEach(async () => {
    usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
    await setWindow(PHONE);
    jest.mocked(Date.now).mockRestore();
    useDebugModeStore.setState({ isEnabled: false });
  });

  it("says the alarm stopped and when its prayer began, in the solved panel", async () => {
    await renderWithTheme(<AlarmCompleteScreen />);

    const panel = within(screen.getByTestId(RINGING_PART.SOLVED));
    expect(panel.getByRole("header", { name: t("alarm.solved.title") })).toBeVisible();
    expect(
      panel.getByText(t("alarm.solved.began", { prayer: t("prayerTimes.fajr"), time: "04:30" }))
    ).toBeVisible();
  });

  it("shows the prayer moment its link carried", async () => {
    mockParams.prayerMoment = prayerMomentParam({
      at: new Date("2026-09-25T04:31:00.000Z").getTime(),
      timezone: "UTC",
    });
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(
      screen.getByText(t("alarm.solved.began", { prayer: t("prayerTimes.fajr"), time: "04:31" }))
    ).toBeVisible();
  });

  it("names no prayer time after an alarm that rang with none", async () => {
    mockParams.prayerMoment = prayerMomentParam(null);
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(
      screen.queryByText(t("alarm.solved.began", { prayer: t("prayerTimes.fajr"), time: "04:30" }))
    ).toBeNull();
  });

  it.each([
    "",
    "{",
    "[]",
    '{"at":"x","timezone":"UTC"}',
    '{"at":1}',
    '{"at":1e300,"timezone":"UTC"}',
    '{"at":1790224200000,"timezone":"No/Such_Zone"}',
  ])("works out the prayer moment when its link carried %j", async (param) => {
    mockParams.prayerMoment = param;
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(
      screen.getByText(t("alarm.solved.began", { prayer: t("prayerTimes.fajr"), time: "04:30" }))
    ).toBeVisible();
  });

  it.each(ALL_TYPES)("has one way out after the %s alarm, and it goes home", async (type) => {
    mockParams.alarmType = type;
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.press(screen.getByRole("button", { name: t("common.close") }));

    expect(router.replace).toHaveBeenCalledWith(BACK_DESTINATION.HOME.href);
    expect(controlProblems()).toEqual([]);
  });

  it.each(SHORT_WINDOWS)(
    "keeps Close in sight under the scrolling message at the largest text, $width x $height",
    async ({ width, height }) => {
      usePreferencesStore.setState({ textSize: TextSize.MAX });
      await setWindow({ width, height });
      await renderWithTheme(
        <View testID={WINDOW_ID} style={{ height }}>
          <AlarmCompleteScreen />
        </View>
      );

      const rows = await layOutHostRows(screen.getByTestId(WINDOW_ID), {
        width,
        direction: locale === AppLocale.AR ? AppDirection.RTL : AppDirection.LTR,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const body = rows(screen.getByTestId(RINGING_PART.BODY));
      const foot = screen.getByTestId(RINGING_PART.FOOT);
      const close = rows(within(foot).getByRole("button", { name: t("common.close") }));

      // The message sits in the scroll above; Close stands outside it.
      expect(
        within(screen.getByTestId(RINGING_PART.BODY)).getByTestId(RINGING_PART.SOLVED)
      ).toBeVisible();
      expect(body.height).toBeGreaterThan(0);
      expect(close.top).toBeGreaterThanOrEqual(body.top + body.height);
      expect(close.top + close.height).toBeLessThanOrEqual(height);
      expect(close.height).toBeGreaterThanOrEqual(MIN_TARGET);
    }
  );

  it("reads the message before Close", async () => {
    await renderWithTheme(<AlarmCompleteScreen />);

    const read = hostNodesIn(screen.getByTestId(RINGING_PART.GROUND));
    const at = (testID: string) => read.indexOf(screen.getByTestId(testID));
    expect(at(RINGING_PART.SOLVED)).toBeLessThan(at(RINGING_PART.FOOT));
  });

  it("draws no streak, however long it is", async () => {
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.queryByText(t("alarm.complete.streak", { count: STREAK }))).toBeNull();
    expect(screen.queryByText(new RegExp(String(STREAK)))).toBeNull();
  });

  it.each([
    [ScheduledAlarmType.FAJR, "alarm.complete.morningDhikr.translation"],
    [ScheduledAlarmType.JUMMAH, "alarm.complete.fridayDhikr.translation"],
  ] as const)("reads the %s dhikr itself, in an Arabic voice", async (type, meaning) => {
    mockParams.alarmType = type;
    await renderWithTheme(<AlarmCompleteScreen />);

    // A label on a box around the words would replace them.
    const dhikr = within(screen.getByTestId(RINGING_PART.SOLVED)).getByText(DHIKR[type]);
    expect(dhikr.props.accessibilityLanguage).toBe(AppLocale.AR);
    expect(screen.queryByLabelText(t(meaning))).toBeNull();
    expect(screen.getByText(t(meaning))).toBeVisible();
  });

  it.each(ALL_TYPES.filter((type) => type !== ScheduledAlarmType.JUMMAH))(
    "keeps the Friday reminder off the %s alarm",
    async (type) => {
      mockParams.alarmType = type;
      await renderWithTheme(<AlarmCompleteScreen />);

      expect(screen.queryByText(t("alarm.complete.friday.subtitle"))).toBeNull();
    }
  );

  it.each([
    [ScheduledAlarmType.FAJR, "alarm.complete.fajr.title", "alarm.complete.fajr.subtitle"],
    [ScheduledAlarmType.JUMMAH, "alarm.complete.friday.title", "alarm.complete.friday.subtitle"],
  ])("greets after the %s alarm, inside the solved panel", async (type, title, subtitle) => {
    mockParams.alarmType = type;
    await renderWithTheme(<AlarmCompleteScreen />);

    const panel = within(screen.getByTestId(RINGING_PART.SOLVED));
    expect(panel.getByText(t(title))).toBeVisible();
    expect(panel.getByText(t(subtitle))).toBeVisible();
  });

  it("greets nobody after a custom alarm", async () => {
    mockParams.alarmType = ScheduledAlarmType.CUSTOM;
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.queryByText(t("alarm.complete.custom.title"))).toBeNull();
    expect(screen.queryByText(t("alarm.complete.custom.subtitle"))).toBeNull();
    expect(screen.queryByText(ANY_DHIKR)).toBeNull();
  });

  it.each(ALL_TYPES)("encourages after the %s alarm", async (type) => {
    mockParams.alarmType = type;
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.getByText(t("alarm.complete.encouragement"))).toBeVisible();
  });

  it("says how long until sunrise after the Fajr alarm", async () => {
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.getByTestId(RINGING_PART.SUNRISE)).toHaveTextContent(
      t("alarm.complete.sunriseIn", { count: 70 })
    );
  });

  it("counts the last seconds before sunrise as one minute", async () => {
    jest.mocked(Date.now).mockReturnValue(new Date("2026-09-25T05:49:40.000Z").getTime());
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.getByText(t("alarm.complete.sunriseIn", { count: 1 }))).toBeVisible();
  });

  it("says how long until sunrise once the day's times load", async () => {
    usePrayerTimesStore.setState({ todayTimings: null });
    await renderWithTheme(<AlarmCompleteScreen />);
    expect(screen.queryByTestId(RINGING_PART.SUNRISE)).toBeNull();

    await act(async () => usePrayerTimesStore.setState({ todayTimings: DAY }));

    expect(screen.getByText(t("alarm.complete.sunriseIn", { count: 70 }))).toBeVisible();
  });

  it("keeps the opening day's sunrise when the next day's times load", async () => {
    await renderWithTheme(<AlarmCompleteScreen />);

    await act(async () =>
      usePrayerTimesStore.setState({
        todayTimings: {
          ...DAY,
          date: 20260926,
          otherTimings: {
            ...DAY.otherTimings,
            [OTHER_TIMING.SUNRISE]: "2026-09-26T05:51:00.000Z",
          },
        },
      })
    );

    expect(screen.getByTestId(RINGING_PART.SUNRISE)).toHaveTextContent(
      t("alarm.complete.sunriseIn", { count: 70 })
    );
  });

  it("says nothing of a sunrise that has passed", async () => {
    jest.mocked(Date.now).mockReturnValue(new Date("2026-09-25T06:00:00.000Z").getTime());
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.queryByTestId(RINGING_PART.SUNRISE)).toBeNull();
  });

  it.each(ALL_TYPES.filter((type) => type !== ScheduledAlarmType.FAJR))(
    "keeps the sunrise off the %s alarm",
    async (type) => {
      mockParams.alarmType = type;
      await renderWithTheme(<AlarmCompleteScreen />);

      expect(screen.queryByTestId(RINGING_PART.SUNRISE)).toBeNull();
    }
  );

  it.each(ALL_TYPES.filter((type) => type !== ScheduledAlarmType.FAJR))(
    "keeps the morning dhikr off the %s alarm",
    async (type) => {
      mockParams.alarmType = type;
      await renderWithTheme(<AlarmCompleteScreen />);

      expect(screen.queryByText(DHIKR[ScheduledAlarmType.FAJR])).toBeNull();
    }
  );

  it.each([undefined, "unknown"])("opens on a link whose type is %s", async (type) => {
    mockParams.alarmType = type;
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.getByRole("header", { name: t("alarm.solved.title") })).toBeVisible();
    expect(screen.queryByText(ANY_DHIKR)).toBeNull();
  });

  it.each([
    [AppMode.LIGHT, BRIGHTNESS.LIGHT],
    [AppMode.DARK, BRIGHTNESS.DARK],
  ] as const)("stands on the %s theme's ringing ground", async (theme, brightness) => {
    await renderWithTheme(<AlarmCompleteScreen />, { theme });

    expect(styleOf(screen.getByTestId(RINGING_PART.GROUND))?.backgroundColor).toBe(
      RINGING_GROUND[brightness].base.hex
    );
  });
});

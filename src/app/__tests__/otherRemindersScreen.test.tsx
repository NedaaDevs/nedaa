// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import OtherRemindersSettings from "@/app/settings/otherReminders";
import { renderRouter, screen } from "expo-router/testing-library";

import { MIDNIGHT_MODE, PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { AppLocale } from "@/enums/app";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { SKY_PART } from "@/components/ui/sky-background";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { usePreferencesStore } from "@/stores/preferences";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { UTC_DAY } from "@/test-helpers/prayerDay";
import { ThemeProvider } from "@/test-helpers/theme";
import type { AladhanMidnightModeId } from "@/types/providers/aladhan";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { LTR_ISOLATE } from "@/utils/digits";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const renderScreen = () =>
  renderRouter(
    { [BACK_DESTINATION.SETTINGS_OTHER_REMINDERS.route]: () => <OtherRemindersSettings /> },
    {
      initialUrl: BACK_DESTINATION.SETTINGS_OTHER_REMINDERS.href,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

type Today = DayPrayerTimes | null;

let mockDuhaOn = false;

jest.mock("@/components/ui/screen-header", () => ({ ScreenHeader: () => null }));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));
jest.mock("@/hooks/useNotificationSettings", () => ({
  useNotificationSettings: () => ({
    otherTimingNotifications: { duha: mockDuhaOn },
    duhaTime: { hour: 9, minute: 0 },
    updateOtherTimingNotification: jest.fn(),
    updateDuhaTime: jest.fn(),
  }),
}));

const NIGHT = "notification.otherTiming.group.night.description";
const ALADHAN_ID = PRAYER_TIME_PROVIDERS.ALADHAN.id;
const MINUTE_OPTION = "a11y.otherTiming.duhaMinute";
const DUHA_AM = "notification.otherTiming.duha.am";
const MORNING_MARK = "AM";
const AFTERNOON_MARK = "PM";

const t = i18n.t.bind(i18n);

/** Only today's timings matter to the screen; the rest of the store stays real. */
const setToday = (today: Today) => usePrayerTimesStore.setState({ todayTimings: today });

const useMidnightMode = (midnightMode: AladhanMidnightModeId) =>
  useProviderSettingsStore.setState({
    currentProviderId: ALADHAN_ID,
    allSettings: { [ALADHAN_ID]: { midnightMode } },
  });

/** Duha on, with hours from 7 up to the hour of `dhuhr`. */
const renderDuha = (dhuhr: string) => {
  mockDuhaOn = true;
  setToday({
    ...UTC_DAY,
    otherTimings: { ...UTC_DAY.otherTimings, sunrise: "2026-11-07T06:00:00" },
    timings: { ...UTC_DAY.timings, dhuhr: `2026-11-07T${dhuhr}:00` },
  });
  return renderScreen();
};

describe("Other reminders", () => {
  beforeEach(async () => {
    await i18n.changeLanguage(AppLocale.EN);
    useAppStore.setState({ locale: AppLocale.EN });
    usePreferencesStore.setState({ use24HourTime: false, useWesternNumerals: true });
    mockDuhaOn = false;
    setToday(null);
  });

  // AlAdhan splits the night by the midnight mode, so the note names that span.
  it.each([
    [MIDNIGHT_MODE.STANDARD, `${NIGHT}.standard`],
    [MIDNIGHT_MODE.JAFARI, `${NIGHT}.jafari`],
  ])("describes the night for midnight mode %i", async (mode, key) => {
    useMidnightMode(mode);
    await renderScreen();

    expect(screen.getByText(i18n.t(key))).toBeOnTheScreen();
  });

  it("draws the sky under the screen", async () => {
    await renderScreen();

    const sky = screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true });
    expect(sky).toHaveLength(1);
  });

  it("marks each group title as a header", async () => {
    await renderScreen();

    expect(
      screen.getByRole("header", { name: t("notification.otherTiming.group.morning") })
    ).toBeTruthy();
  });

  describe("Duha hour", () => {
    it("speaks each hour with its own period", async () => {
      await renderDuha("13:10");

      expect(
        screen.getByRole("radio", { name: t("a11y.time.am", { time: "11:00" }) })
      ).toBeTruthy();
      expect(
        screen.getByRole("radio", { name: t("a11y.time.pm", { time: "12:00" }) })
      ).toBeTruthy();
      expect(screen.getByRole("radio", { name: t("a11y.time.pm", { time: "1:00" }) })).toBeTruthy();
    });

    it("speaks a midday hour in Arabic words", async () => {
      await i18n.changeLanguage(AppLocale.AR);
      useAppStore.setState({ locale: AppLocale.AR });
      await renderDuha("12:10");

      expect(
        screen.getByRole("radio", {
          name: t("a11y.time.onTheHour", {
            hour: t("a11y.time.hours.12"),
            period: t("a11y.time.periods.noon"),
          }),
        })
      ).toBeTruthy();
    });

    it("draws the hour on the reader's 12-hour clock", async () => {
      await renderDuha("13:10");

      expect(screen.getByText("1")).toBeTruthy();
      expect(screen.queryByText("13")).toBeNull();
    });

    it("draws the hour on the reader's 24-hour clock", async () => {
      usePreferencesStore.setState({ use24HourTime: true });
      await renderDuha("13:10");

      expect(screen.getByText("13")).toBeTruthy();
      expect(screen.getByRole("radio", { name: "13:00" })).toBeTruthy();
    });

    it("shows the morning caption only while every hour is before noon", async () => {
      await renderDuha("11:50");

      expect(screen.getAllByText(t(DUHA_AM))).toHaveLength(1);
      expect(screen.queryByText(AFTERNOON_MARK)).toBeNull();
    });

    it("marks each hour, not the row, once the hours reach noon", async () => {
      await renderDuha("13:10");

      // Hours 7 to 11, then 12 and 13; a caption would add one more AM.
      expect(screen.getAllByText(MORNING_MARK)).toHaveLength(5);
      expect(screen.getAllByText(AFTERNOON_MARK)).toHaveLength(2);
    });

    it("marks noon itself as PM", async () => {
      await renderDuha("12:10");

      expect(screen.getAllByText(AFTERNOON_MARK)).toHaveLength(1);
    });

    it.each(["11:50", "13:10"])(
      "draws no period on a 24-hour clock when Dhuhr is at %s",
      async (dhuhr) => {
        usePreferencesStore.setState({ use24HourTime: true });
        await renderDuha(dhuhr);

        expect(screen.queryByText(MORNING_MARK)).toBeNull();
        expect(screen.queryByText(AFTERNOON_MARK)).toBeNull();
      }
    );

    it("groups the hours under their name", async () => {
      await renderDuha("11:50");

      expect(screen.getByLabelText(t("notification.otherTiming.duha.hourLabel"))).toHaveProp(
        "accessibilityRole",
        "radiogroup"
      );
    });
  });

  describe("Duha minute", () => {
    it("speaks a count of minutes, and no count for the top of the hour", async () => {
      await renderDuha("11:50");

      expect(screen.getByRole("radio", { name: t(MINUTE_OPTION, { count: 15 }) })).toBeTruthy();
      const onTheHour = t(MINUTE_OPTION, { count: 0 });
      expect(onTheHour).not.toMatch(/\d/);
      expect(screen.getByRole("radio", { name: onTheHour })).toBeTruthy();
    });

    it("gives Arabic a word for the top of the hour and a form for each count", async () => {
      await i18n.changeLanguage(AppLocale.AR);

      const forms = [0, 1, 2, 3, 15].map((count) => t(MINUTE_OPTION, { count }));
      expect(new Set(forms).size).toBe(forms.length);
      expect(forms[0]).not.toMatch(/[\d٠-٩]/);
    });

    // The colon is neutral, so it moves to the far side in a right-to-left row.
    it("isolates the drawn minute from the row's direction", async () => {
      await renderDuha("11:50");

      expect(screen.getByText(`${LTR_ISOLATE.OPEN}:15${LTR_ISOLATE.CLOSE}`)).toBeTruthy();
    });

    it("groups the minutes under their name", async () => {
      await renderDuha("11:50");

      expect(screen.getByLabelText(t("notification.otherTiming.duha.minuteLabel"))).toHaveProp(
        "accessibilityRole",
        "radiogroup"
      );
    });
  });
});

import { StyleSheet } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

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
import { RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { renderWithTheme } from "@/test-helpers/theme";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { formatPrayerTime } from "@/utils/date";
import { todayOtherTimes } from "@/utils/todayOtherTimes";
import { controlProblems } from "@/test-helpers/controls";
import { fontSizeOf } from "@/test-helpers/text";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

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

const openRow = () =>
  screen.getByRole("button", { name: new RegExp(`^${i18n.t("otherTimings.title")}`) });

describe("OtherTimes", () => {
  beforeEach(() => {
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

  it("opens to the day's other times, each with its time", async () => {
    await renderWithTheme(<OtherTimes />);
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
    await renderWithTheme(<OtherTimes />);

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
      await renderWithTheme(<OtherTimes />);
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
      await renderWithTheme(<OtherTimes />);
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
    await renderWithTheme(<OtherTimes />);

    for (const name of todayOtherTimes(DAY)) {
      expect(
        screen.getByText(i18n.t(OTHER_TIME_LABEL_KEY[name]), { includeHiddenElements: true }).props
          .numberOfLines
      ).toBeUndefined();
    }
  });

  it("shows sunrise on the closed row, said with the title", async () => {
    await renderWithTheme(<OtherTimes />);
    const sunrise = formatPrayerTime(OTHER[OTHER_TIMING.SUNRISE], "UTC", {
      locale: AppLocale.EN,
      use24HourTime: false,
    });

    expect(screen.getByText(sunrise)).toBeOnTheScreen();
    expect(screen.getByText(i18n.t("otherTimings.sunrise"))).toBeOnTheScreen();
    expect(openRow().props.accessibilityLabel).toContain(i18n.t("otherTimings.sunrise"));
  });

  it("lists sunset, then the night in the order it comes", async () => {
    await renderWithTheme(<OtherTimes />);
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
    await renderWithTheme(<OtherTimes />);

    expect(
      screen.queryByText(i18n.t(OTHER_TIME_LABEL_KEY[OTHER_TIMING.SUNSET]), {
        includeHiddenElements: true,
      })
    ).toBeNull();
  });

  // A secondary door at the quiet level: muted summary, no rule above or below.
  it("sits quiet, with a muted summary and no rule", async () => {
    await renderWithTheme(<OtherTimes />);

    expect(screen.getByText(i18n.t("otherTimings.title"))).toHaveStyle({
      color: config.themes.light.mutedSky.val,
    });
    const root = StyleSheet.flatten(screen.getByTestId(DISCLOSURE_PART.ROOT).props.style);
    expect(root.borderBottomWidth).toBeUndefined();
    expect(root.borderTopWidth).toBeUndefined();
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderWithTheme(<OtherTimes />);

    expect(controlProblems()).toEqual([]);
  });
});

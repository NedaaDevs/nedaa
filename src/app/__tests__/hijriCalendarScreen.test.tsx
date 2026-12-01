// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import HijriCalendar from "@/app/hijri-calendar";
import HijriConverter from "@/app/hijri-converter";
import { useEffect, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  processColor,
  ScrollView,
  StyleSheet,
  Text,
} from "react-native";
import { format } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import { act, fireEvent, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { A11Y_ACTION } from "@/constants/Accessibility";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HIJRI_YEAR_MAX, HIJRI_YEAR_MIN, RAMADAN_MONTH } from "@/constants/Hijri";
import {
  FAST_PRAYERS,
  HIJRI_CALENDAR_PARAM,
  HIJRI_CALENDAR_SECTION,
  HIJRI_CALENDAR_TEST_ID,
  TODAY_BAR,
} from "@/constants/HijriCalendar";
import { IMPORTANT_DAYS, ImportantDayId } from "@/constants/ImportantDays";
import { PRAYER_TIME_CELL_TEXT } from "@/components/today/PrayerTimeCell";
import { ERROR_LINE_PART } from "@/components/ui/error-line";
import { sizeValuesOf } from "@/components/ui/text/sizing";
import {
  MOON_DISC,
  MOON_DISC_PART,
  MOON_GLYPH_VARIANT,
  MOON_PHASE,
  MOON_PHASE_NAME_KEY,
  type MoonPhaseId,
} from "@/constants/MoonPhase";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { PRAYER_ID, PRAYER_TIME_CELL_SIZE } from "@/constants/Prayer";
import { AppLocale } from "@/enums/app";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import i18n, { I18N_NAMESPACE } from "@/localization/i18n";
import { PrayerTimesDB } from "@/services/db";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { usePreferencesStore } from "@/stores/preferences";
import { controlProblems } from "@/test-helpers/controls";
import { gregorianOf } from "@/test-helpers/hijriCalendarModel";
import { hijriDateRaw, hijriDateUrl, routesNamed } from "@/test-helpers/hijriDateRoute";
import { fontSizeOf, styleOf } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { deviceTimeZone } from "@/utils/date";
import { hijriDateParams } from "@/utils/hijriConverter";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
// hijri-native is a native module; the model gives every month a fixed length.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));
// The stored prayer days, keyed by their YYYYMMDD date.
const mockStoredDays = new Map<number, DayPrayerTimes>();
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock("@/services/db", () => ({
  PrayerTimesDB: {
    getPrayerTimesByDate: jest.fn(async (date: number) => mockStoredDays.get(date) ?? null),
  },
}));

const t = i18n.t.bind(i18n);
const hidden = { includeHiddenElements: true } as const;
const SUNDAY = 0;
const SATURDAY = 6;
const JUMADA_THANI = 6;
const RAJAB = 7;
const DHUL_HIJJAH = 12;

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;
const Params = () => <Text testID="params">{JSON.stringify(useLocalSearchParams())}</Text>;

/** Moves the rendered screen's clock, as midnight would. */
const clock = { set: (_now: Date) => {} };

const Clock = ({ start, children }: { start: Date; children: ReactNode }) => {
  const [now, setNow] = useState(start);
  useEffect(() => {
    clock.set = setNow;
  }, []);
  return <SimulatedClockContext value={now}>{children}</SimulatedClockContext>;
};

const renderAt = (
  now: Date,
  {
    isRTL = false,
    url = BACK_DESTINATION.HIJRI_CALENDAR.href as string,
    // The real converter, for a round trip between the two screens.
    converter = false,
  } = {}
) =>
  renderRouter(
    {
      [BACK_DESTINATION.HIJRI_CALENDAR.route]: () => (
        <>
          <HijriCalendar />
          <Pathname />
        </>
      ),
      [BACK_DESTINATION.SETTINGS_HIJRI.route]: () => <Pathname />,
      [BACK_DESTINATION.HIJRI_CONVERTER.route]: () =>
        converter ? (
          <HijriConverter />
        ) : (
          <>
            <Pathname />
            <Params />
          </>
        ),
    },
    {
      initialUrl: url,
      wrapper: ({ children }) => (
        <ThemeProvider isRTL={isRTL}>
          <Clock start={now}>{children}</Clock>
        </ThemeProvider>
      ),
    }
  );

/** Steps one of the converter's columns up, as a screen reader swipe would. */
const stepConverter = (name: string) =>
  act(() =>
    screen
      .getByRole("adjustable", { name: t(name) })
      .props.onAccessibilityAction({ nativeEvent: { actionName: A11Y_ACTION.INCREMENT } })
  );

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const monthName = (month: number) => t(`hijriMonths.${month - 1}`);
const marked = (mark: string, name: string) =>
  t("hijriCalendar.markedAs", { mark: t(mark), name: t(name) });
/** A day's button, by the start of its spoken name. */
const dayButton = (weekday: string, day: number, month: number) =>
  screen.getByRole("button", { name: new RegExp(`^${weekday} ${day} ${monthName(month)},`) });
const selectedDays = () => screen.queryAllByRole("button", { selected: true });
/** The one selected day's spoken name. */
const selectedLabel = () => {
  const [day] = selectedDays();
  expect(selectedDays()).toHaveLength(1);
  return day.props.accessibilityLabel as string;
};
/** The month title: a button that opens the jump panel. */
const monthTitle = (month: number) =>
  screen.getByRole("button", { name: new RegExp(`^${escapeRegExp(monthName(month))} `) });
const todayAction = () => screen.queryByRole("button", { name: t("a11y.hijriCalendar.today") });

/** 14 Jumada al-Thani 1448, a Tuesday and a White Day. */
const TODAY = gregorianOf(1448, JUMADA_THANI, 14);
/** The model's Jumada al-Thani runs 29 days. */
const MONTH_END = gregorianOf(1448, JUMADA_THANI, 29);
const NEXT_MONTH_START = gregorianOf(1448, RAJAB, 1);

describe("Hijri calendar", () => {
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({ weekStartsOn: SUNDAY });
  });
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it("opens on today's month with today selected and its detail shown", async () => {
    await renderAt(TODAY);

    expect(monthTitle(JUMADA_THANI)).toBeTruthy();
    expect(dayButton("Tuesday", 14, JUMADA_THANI).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(selectedDays()).toHaveLength(1);
    expect(
      screen.getByText(
        t("hijriCalendar.dayTitle", {
          weekday: "Tuesday",
          day: "14",
          month: monthName(JUMADA_THANI),
          year: t("hijriCalendar.yearAh", { year: "1448" }),
        })
      )
    ).toBeTruthy();
    expect(screen.getByText(t("hijriCalendar.observances.whiteDays"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("a11y.hijriCalendar.today") })).toBeNull();
    expect(controlProblems()).toEqual([]);
  });

  it("selects nothing in another month and comes back to today", async () => {
    await renderAt(TODAY);

    await userEvent.press(screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") }));

    expect(monthTitle(JUMADA_THANI + 1)).toBeTruthy();
    expect(selectedDays()).toHaveLength(0);
    expect(screen.queryByText(t("hijriCalendar.nothingMarked"))).toBeNull();

    await userEvent.press(screen.getByRole("button", { name: t("a11y.hijriCalendar.today") }));

    expect(dayButton("Tuesday", 14, JUMADA_THANI).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it("shows the day a reader picks", async () => {
    await renderAt(TODAY);

    await userEvent.press(dayButton("Wednesday", 1, JUMADA_THANI));

    expect(dayButton("Wednesday", 1, JUMADA_THANI).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(selectedDays()).toHaveLength(1);
    expect(screen.getByText(t("hijriCalendar.nothingMarked"))).toBeTruthy();
  });

  it("drops a pick when midnight turns the month and selects the new today", async () => {
    await renderAt(MONTH_END);
    await userEvent.press(dayButton("Tuesday", 28, JUMADA_THANI));

    await act(() => clock.set(NEXT_MONTH_START));

    expect(monthTitle(RAJAB)).toBeTruthy();
    expect(selectedLabel()).toMatch(new RegExp(` 1 ${monthName(RAJAB)},`));
  });

  it("shows today once today moves into the month on screen", async () => {
    await renderAt(MONTH_END);
    await userEvent.press(screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") }));
    expect(todayAction()).toBeTruthy();

    await act(() => clock.set(NEXT_MONTH_START));

    expect(selectedLabel()).toMatch(new RegExp(` 1 ${monthName(RAJAB)},`));
    expect(todayAction()).toBeNull();
  });

  it("opens at the table's first month when the clock is before it", async () => {
    await renderAt(gregorianOf(HIJRI_YEAR_MIN - 1, JUMADA_THANI, 1));

    expect(monthTitle(1)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") }).props
        .accessibilityState
    ).toMatchObject({ disabled: false });
    expect(
      screen.getByText(
        t("hijriCalendar.rangeStart", {
          year: t("hijriCalendar.yearAh", { year: String(HIJRI_YEAR_MIN) }),
        })
      )
    ).toBeTruthy();
    expect(selectedDays()).toHaveLength(0);
    expect(todayAction()).toBeNull();
  });

  it("says the month's span in words", async () => {
    await renderAt(TODAY);

    expect(monthTitle(JUMADA_THANI).props.accessibilityLabel).toBe(
      t("a11y.hijriCalendar.jump.open", {
        month: monthName(JUMADA_THANI),
        year: t("a11y.hijriCalendar.yearAh", { year: "1448" }),
        span: t("a11y.hijriCalendar.monthSpan", { from: "November", to: "December 2026" }),
      })
    );
  });

  it("announces a picked day once, and not the day it opens on", async () => {
    // React Native's test setup already mocks it, so earlier tests' calls count.
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await renderAt(TODAY);
    expect(announce).not.toHaveBeenCalled();

    await userEvent.press(dayButton("Wednesday", 1, JUMADA_THANI));

    expect(announce).toHaveBeenCalledTimes(1);
    const [said] = announce.mock.calls[0];
    expect(said).toContain(t("hijriCalendar.nothingMarked"));

    await userEvent.press(dayButton("Monday", 13, JUMADA_THANI));

    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce.mock.calls[1][0]).not.toMatch(/\.\./);
  });

  it("opens on the date the route carries, picked and quiet", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await renderAt(TODAY, {
      url: hijriDateUrl(BACK_DESTINATION.HIJRI_CALENDAR.href, {
        year: 1448,
        month: RAJAB,
        day: 13,
      }),
    });

    expect(monthTitle(RAJAB)).toBeTruthy();
    expect(selectedLabel()).toMatch(new RegExp(`^\\w+ 13 ${monthName(RAJAB)},`));
    expect(
      screen.getByText(
        t("hijriCalendar.dayTitle", {
          weekday: format(gregorianOf(1448, RAJAB, 13), "EEEE"),
          day: "13",
          month: monthName(RAJAB),
          year: t("hijriCalendar.yearAh", { year: "1448" }),
        })
      )
    ).toBeTruthy();
    expect(announce).not.toHaveBeenCalled();
  });

  it.each([
    ["a year outside the table", { year: 1520, month: RAJAB, day: 1 }],
    ["a day the month lacks", { year: 1448, month: 8, day: 30 }],
    ["a malformed year", { year: "14x8", month: RAJAB, day: 1 }],
    ["a missing day", { year: 1448, month: RAJAB }],
  ])("opens on today for %s", async (_case, parts) => {
    await renderAt(TODAY, { url: hijriDateUrl(BACK_DESTINATION.HIJRI_CALENDAR.href, parts) });

    expect(monthTitle(JUMADA_THANI)).toBeTruthy();
    expect(dayButton("Tuesday", 14, JUMADA_THANI).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it("follows a new date in the route while it is open", async () => {
    await renderAt(TODAY, {
      url: hijriDateUrl(BACK_DESTINATION.HIJRI_CALENDAR.href, {
        year: 1448,
        month: RAJAB,
        day: 13,
      }),
    });

    await act(() => router.setParams(hijriDateRaw({ year: 1449, month: 1, day: 10 })));

    expect(monthTitle(1)).toBeTruthy();
    expect(selectedLabel()).toMatch(new RegExp(`^\\w+ 10 ${monthName(1)},`));
  });

  it("converts the picked day in the converter", async () => {
    await renderAt(TODAY);
    await userEvent.press(dayButton("Monday", 13, JUMADA_THANI));

    await userEvent.press(screen.getByRole("button", { name: t("hijriCalendar.convertThis") }));

    expect(screen.getByTestId("pathname").props.children).toBe(
      BACK_DESTINATION.HIJRI_CONVERTER.href
    );
    expect(JSON.parse(screen.getByTestId("params").props.children)).toMatchObject(
      hijriDateParams({ year: 1448, month: JUMADA_THANI, day: 13 })
    );
  });

  it("returns to the one calendar below the converter, on the converted date", async () => {
    const result = await renderAt(TODAY, { converter: true });
    await userEvent.press(dayButton("Monday", 13, JUMADA_THANI));
    await userEvent.press(screen.getByRole("button", { name: t("hijriCalendar.convertThis") }));
    await stepConverter("hijriConverter.day");

    await userEvent.press(screen.getByRole("button", { name: t("hijriConverter.showInCalendar") }));

    expect(routesNamed(result.getRouterState(), BACK_DESTINATION.HIJRI_CALENDAR.route)).toBe(1);
    expect(result.getPathname()).toBe(BACK_DESTINATION.HIJRI_CALENDAR.href);
    expect(selectedLabel()).toMatch(new RegExp(`^\\w+ 14 ${monthName(JUMADA_THANI)},`));
  });

  it("closes the jump panel to show the month of a date carried back", async () => {
    await renderAt(TODAY, { converter: true });
    await userEvent.press(dayButton("Monday", 13, JUMADA_THANI));
    await userEvent.press(monthTitle(JUMADA_THANI));
    expect(screen.queryByLabelText(t("a11y.hijriCalendar.jump.panel"))).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: t("hijriCalendar.convertThis") }));
    await stepConverter("hijriConverter.day");

    await userEvent.press(screen.getByRole("button", { name: t("hijriConverter.showInCalendar") }));

    expect(screen.queryByLabelText(t("a11y.hijriCalendar.jump.panel"))).toBeNull();
    expect(selectedLabel()).toMatch(new RegExp(`^\\w+ 14 ${monthName(JUMADA_THANI)},`));
  });

  it("closes the jump panel when a date arrives while it is open", async () => {
    await renderAt(TODAY);
    await userEvent.press(monthTitle(JUMADA_THANI));
    expect(screen.queryByLabelText(t("a11y.hijriCalendar.jump.panel"))).toBeTruthy();

    await act(() => router.setParams(hijriDateRaw({ year: 1448, month: RAJAB, day: 13 })));

    expect(screen.queryByLabelText(t("a11y.hijriCalendar.jump.panel"))).toBeNull();
    expect(selectedLabel()).toMatch(new RegExp(`^\\w+ 13 ${monthName(RAJAB)},`));
  });

  it("shows a carried date again after browsing away from it", async () => {
    const carried = { year: 1448, month: RAJAB, day: 13 };
    await renderAt(TODAY, { url: hijriDateUrl(BACK_DESTINATION.HIJRI_CALENDAR.href, carried) });
    await userEvent.press(
      screen.getByRole("button", { name: t("a11y.hijriCalendar.previousMonth") })
    );
    expect(monthTitle(JUMADA_THANI)).toBeTruthy();

    await act(() => router.setParams(hijriDateRaw(carried)));

    expect(monthTitle(RAJAB)).toBeTruthy();
    expect(selectedLabel()).toMatch(new RegExp(`^\\w+ 13 ${monthName(RAJAB)},`));
  });

  it("names the weekly marks once, before the grid", async () => {
    await renderAt(TODAY);

    expect(
      screen.getByLabelText(
        t("a11y.sentences", {
          first: marked(
            "hijriCalendar.legend.recommendedFast",
            "hijriCalendar.observances.mondayThursday"
          ),
          second: marked("hijriCalendar.legend.blessedDay", "hijriCalendar.observances.friday"),
        })
      )
    ).toBeTruthy();
    for (const [mark, name] of [
      ["hijriCalendar.legend.recommendedFast", "hijriCalendar.observances.mondayThursday"],
      ["hijriCalendar.legend.blessedDay", "hijriCalendar.observances.friday"],
    ]) {
      expect(
        screen.queryAllByRole("button", {
          name: new RegExp(escapeRegExp(marked(mark, name))),
        })
      ).toHaveLength(0);
    }
  });

  it("drops the weekly fast in Ramadan and marks the last ten nights", async () => {
    await renderAt(gregorianOf(1448, RAMADAN_MONTH, 9));

    expect(
      screen.getByLabelText(
        marked("hijriCalendar.legend.blessedDay", "hijriCalendar.observances.friday")
      )
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: new RegExp(
          `21 ${monthName(RAMADAN_MONTH)},.*${marked("hijriCalendar.legend.nightWorship", "hijriCalendar.observances.ramadanLastTen")}`
        ),
      })
    ).toBeTruthy();
    expect(screen.queryByText(t("hijriCalendar.legend.recommendedFast"))).toBeNull();
  });

  it("lets Tashreeq clear the White Day on the 13th of Dhu al-Hijjah", async () => {
    await renderAt(gregorianOf(1448, DHUL_HIJJAH, 13));

    expect(screen.getByText(t("hijriCalendar.observances.ayyamAlTashreeq"))).toBeTruthy();
    expect(screen.queryByText(t("hijriCalendar.observances.whiteDays"))).toBeNull();
  });

  it("stops at the first month of the table", async () => {
    await renderAt(gregorianOf(HIJRI_YEAR_MIN, 1, 1));

    const previous = screen.getByRole("button", { name: t("a11y.hijriCalendar.previousMonth") });
    expect(previous.props.accessibilityState).toMatchObject({ disabled: true });
    expect(
      screen.getByText(
        t("hijriCalendar.rangeStart", {
          year: t("hijriCalendar.yearAh", { year: String(HIJRI_YEAR_MIN) }),
        })
      )
    ).toBeTruthy();
  });

  it("stops at the last month of the table", async () => {
    await renderAt(gregorianOf(HIJRI_YEAR_MAX, DHUL_HIJJAH, 1));

    const next = screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") });
    expect(next.props.accessibilityState).toMatchObject({ disabled: true });
    expect(
      screen.getByText(
        t("hijriCalendar.rangeEnd", {
          year: t("hijriCalendar.yearAh", { year: String(HIJRI_YEAR_MAX) }),
        })
      )
    ).toBeTruthy();
  });

  it("moves every date by the offset and leads to its setting", async () => {
    useAppStore.setState({ hijriDaysOffset: 1 });
    await renderAt(TODAY);

    expect(dayButton("Tuesday", 15, JUMADA_THANI).props.accessibilityLabel).toMatch(
      /, 24 November/
    );
    expect(dayButton("Tuesday", 15, JUMADA_THANI).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(
      screen.getByText(
        t("hijriCalendar.offsetLine", {
          value: t("settings.hijri.date.adjustments.plusDays", { count: 1 }),
        })
      )
    ).toBeTruthy();

    const change = screen.getByRole("button", { name: t("a11y.hijriCalendar.changeOffset") });
    expect(change.props.accessibilityHint).toBe(
      t("a11y.opens", { name: t(BACK_DESTINATION.SETTINGS_HIJRI.title) })
    );
    await userEvent.press(change);

    expect(screen.getByTestId("pathname").props.children).toBe(
      BACK_DESTINATION.SETTINGS_HIJRI.href
    );
  });

  it("hides the offset line when no offset is set", async () => {
    await renderAt(TODAY);

    expect(screen.queryByRole("button", { name: t("a11y.hijriCalendar.changeOffset") })).toBeNull();
  });

  // The renderer does not mirror, so logical order is what the props hold.
  it.each([
    [AppLocale.AR, "hijriMonthsInDate"],
    [AppLocale.UR, "hijriMonths"],
  ] as const)("writes a %s date with the month name from %s", async (locale, list) => {
    await act(() => i18n.changeLanguage(locale));
    useAppStore.setState({ locale });
    usePreferencesStore.setState({ useWesternNumerals: true });
    await renderAt(gregorianOf(1448, DHUL_HIJJAH, 20));

    const name = i18n.getResource(locale, I18N_NAMESPACE, list)[DHUL_HIJJAH - 1];
    expect(name).not.toBe(t(`hijriMonths.${DHUL_HIJJAH - 1}`, { lng: AppLocale.EN }));
    expect(screen.getByText(new RegExp(` 20 ${name} `))).toBeTruthy();
    expect(monthTitle(DHUL_HIJJAH)).toBeTruthy();
  });

  it("runs the Arabic week from Saturday in logical order", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ weekStartsOn: SATURDAY });
    await renderAt(TODAY, { isRTL: true });

    const names = t("weekdaysShort", { returnObjects: true }) as string[];
    const expected = Array.from({ length: 7 }, (_, i) => names[(SATURDAY + i) % 7]);
    const header = screen
      .getAllByTestId(HIJRI_CALENDAR_TEST_ID.WEEKDAY)
      .map((node) => node.props.children);
    expect(header).toEqual(expected);
    expect(controlProblems()).toEqual([]);
  });
});

const CITY = "Riyadh";

/** A device-clock moment in November 2026. */
const nov = (day: number, hours: number, minutes = 0) => new Date(2026, 10, day, hours, minutes);

/** A stored day whose Fajr and Maghrib fall at these instants, kept in `timezone`. */
const storedDay = (
  date: number,
  fajr: Date,
  maghrib: Date,
  timezone = deviceTimeZone()
): DayPrayerTimes => {
  const [begins, ends] = [fajr.toISOString(), maghrib.toISOString()];
  const timings = {
    [PRAYER_ID.FAJR]: begins,
    [PRAYER_ID.DHUHR]: ends,
    [PRAYER_ID.ASR]: ends,
    [PRAYER_ID.MAGHRIB]: ends,
    [PRAYER_ID.ISHA]: ends,
  };
  return {
    date,
    timezone,
    timings,
    otherTimings: {
      sunrise: begins,
      sunset: ends,
      imsak: begins,
      midnight: ends,
      firstthird: ends,
      lastthird: ends,
    },
  };
};

// Each day is kept in the device's own zone, so its times read the same on any machine.
const NOV_23 = storedDay(20261123, nov(23, 4, 53), nov(23, 17, 5));
const NOV_24 = storedDay(20261124, nov(24, 4, 54), nov(24, 17, 4));
const NOV_25 = storedDay(20261125, nov(25, 4, 55), nov(25, 17, 3));

const fastTitle = () => t("hijriCalendar.fastTimes.title", { city: CITY });
const queryFastTitle = () => screen.queryByText(fastTitle());
const nextLabel = () => t("hijriCalendar.fastTimes.next");
const fastRow = (id: (typeof FAST_PRAYERS)[number]["id"]) =>
  within(screen.getByTestId(HIJRI_CALENDAR_TEST_ID.FAST_ROW[id]));
const spyAnnounce = () =>
  // React Native's test setup already mocks it, so earlier tests' calls count.
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
/** Replaces the store's days, as every write of the stored days does. */
const timesWritten = () => act(() => usePrayerTimesStore.setState({ twoWeeksTimings: [] }));

describe("Hijri calendar coming occasions", () => {
  const RAMADAN_KEY = IMPORTANT_DAYS.find((def) => def.id === ImportantDayId.RAMADAN)!.i18nKey;
  /** An occasion's row, by the start of its spoken name. */
  const occasionRow = (key: string) =>
    screen.getByRole("button", { name: new RegExp(`^${escapeRegExp(t(key))}, `) });
  const layout = (testID: string, y: number) =>
    fireEvent(screen.getByTestId(testID), "layout", {
      nativeEvent: { layout: { x: 0, y, width: 390, height: 400 } },
    });

  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({ weekStartsOn: SUNDAY });
  });

  it("lists every coming occasion, with no link onward", async () => {
    await renderAt(TODAY);

    expect(screen.getByRole("header", { name: t("importantDays.upcoming") })).toBeTruthy();
    IMPORTANT_DAYS.forEach((def) => expect(occasionRow(def.i18nKey)).toBeTruthy());
    expect(screen.queryByRole("button", { name: t("a11y.importantDays.calendarLink") })).toBeNull();
  });

  it("opens an occasion's month with its day picked, and goes to the top", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockClear();
    await renderAt(TODAY);

    await userEvent.press(occasionRow(RAMADAN_KEY));

    expect(monthTitle(RAMADAN_MONTH)).toBeTruthy();
    expect(selectedLabel()).toMatch(new RegExp(`^\\w+ 1 ${monthName(RAMADAN_MONTH)},`));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 0 }));
    scrollTo.mockRestore();
  });

  const CONTENT_Y = 120;
  const OCCASIONS_Y = 900;
  const toOccasionsUrl = `${BACK_DESTINATION.HIJRI_CALENDAR.href}?${HIJRI_CALENDAR_PARAM.SECTION}=${HIJRI_CALENDAR_SECTION.OCCASIONS}`;

  it("opens on the occasions when the route asks, today still picked", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockClear();
    await renderAt(TODAY, { url: toOccasionsUrl });

    await layout(HIJRI_CALENDAR_TEST_ID.CONTENT, CONTENT_Y);
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y);

    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: CONTENT_Y + OCCASIONS_Y }));
    expect(dayButton("Tuesday", 14, JUMADA_THANI).props.accessibilityState).toMatchObject({
      selected: true,
    });
    scrollTo.mockRestore();
  });

  // A screen reader, switch or keyboard activates without a touch.
  it("stays where a row press without a touch leaves it", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockClear();
    await renderAt(TODAY, { url: toOccasionsUrl });
    await layout(HIJRI_CALENDAR_TEST_ID.CONTENT, CONTENT_Y);
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y);

    await fireEvent.press(occasionRow(RAMADAN_KEY));
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ y: 0 }));

    const calls = scrollTo.mock.calls.length;
    await layout(HIJRI_CALENDAR_TEST_ID.CONTENT, CONTENT_Y);
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y + 80);
    expect(scrollTo).toHaveBeenCalledTimes(calls);
    scrollTo.mockRestore();
  });

  it("stops following the occasions once the page is dragged", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockClear();
    await renderAt(TODAY, { url: toOccasionsUrl });
    await layout(HIJRI_CALENDAR_TEST_ID.CONTENT, CONTENT_Y);
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y);

    await fireEvent(screen.getByTestId(HIJRI_CALENDAR_TEST_ID.SCROLL), "scrollBeginDrag");
    const calls = scrollTo.mock.calls.length;
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y + 80);
    expect(scrollTo).toHaveBeenCalledTimes(calls);
    scrollTo.mockRestore();
  });

  // The day's fast times load after the first layout and push the list down.
  it("follows the occasions down as the day above grows, until a touch", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockClear();
    await renderAt(TODAY, { url: toOccasionsUrl });
    await layout(HIJRI_CALENDAR_TEST_ID.CONTENT, CONTENT_Y);
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y);

    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y + 160);
    expect(scrollTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ y: CONTENT_Y + OCCASIONS_Y + 160 })
    );

    await fireEvent(screen.getByTestId(HIJRI_CALENDAR_TEST_ID.CONTENT), "touchStart");
    const calls = scrollTo.mock.calls.length;
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, OCCASIONS_Y + 300);
    expect(scrollTo).toHaveBeenCalledTimes(calls);
    scrollTo.mockRestore();
  });

  it("stays at the top when the route asks for nothing", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockClear();
    await renderAt(TODAY);

    await layout(HIJRI_CALENDAR_TEST_ID.CONTENT, 120);
    await layout(HIJRI_CALENDAR_TEST_ID.OCCASIONS, 900);

    expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockRestore();
  });
});

describe("Hijri calendar fast times", () => {
  beforeEach(() => {
    mockStoredDays.clear();
    jest.mocked(PrayerTimesDB.getPrayerTimesByDate).mockClear();
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({
      weekStartsOn: SUNDAY,
      use24HourTime: true,
      useWesternNumerals: true,
    });
    useLocationStore.setState({
      previousPlace: null,
      localizedLocation: { city: CITY, country: "Saudi Arabia" },
    });
    usePrayerTimesStore.setState({ twoWeeksTimings: null });
  });

  it("shows when a fast day's fast begins and ends", async () => {
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(TODAY);

    expect(await screen.findByText("04:54")).toBeTruthy();
    expect(screen.getByText("17:04")).toBeTruthy();
    expect(screen.getByRole("header", { name: fastTitle() })).toBeTruthy();
    expect(screen.getByText(t("hijriCalendar.fastTimes.begins"))).toBeTruthy();
    expect(screen.getByText(t("hijriCalendar.fastTimes.ends"))).toBeTruthy();
    expect(screen.queryByText(t("hijriCalendar.fastTimes.notAvailable"))).toBeNull();
  });

  it("writes the times in the stored day's zone, not the device's", async () => {
    const [fajr, maghrib] = [nov(24, 4, 54), nov(24, 17, 4)];
    const tokyo = "Asia/Tokyo";
    const inTokyo = (moment: Date) => formatInTimeZone(moment, tokyo, "HH:mm");
    // A zone whose clock differs from the device's at these instants.
    const zone = inTokyo(fajr) === format(fajr, "HH:mm") ? "America/New_York" : tokyo;
    mockStoredDays.set(NOV_24.date, storedDay(NOV_24.date, fajr, maghrib, zone));
    await renderAt(TODAY);

    expect(await screen.findByText(formatInTimeZone(fajr, zone, "HH:mm"))).toBeTruthy();
    expect(screen.getByText(formatInTimeZone(maghrib, zone, "HH:mm"))).toBeTruthy();
    expect(screen.queryByText("04:54")).toBeNull();
    expect(screen.queryByText("17:04")).toBeNull();
  });

  it("says the times are not available for a day with no stored times", async () => {
    mockStoredDays.set(NOV_25.date, NOV_25);
    await renderAt(TODAY);

    expect(await screen.findByText(t("hijriCalendar.fastTimes.notAvailable"))).toBeTruthy();
    expect(screen.getByText(fastTitle())).toBeTruthy();
    expect(screen.queryByText("04:55")).toBeNull();
    expect(screen.queryByText("04:54")).toBeNull();
  });

  it("counts a failed read as not stored, and says so once", async () => {
    const announce = spyAnnounce();
    jest.mocked(PrayerTimesDB.getPrayerTimesByDate).mockRejectedValueOnce(new Error("read failed"));
    await renderAt(gregorianOf(1448, JUMADA_THANI, 12));

    await userEvent.press(dayButton("Tuesday", 14, JUMADA_THANI));

    expect(await screen.findByText(t("hijriCalendar.fastTimes.notAvailable"))).toBeTruthy();
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0][0]).toContain(t("hijriCalendar.fastTimes.notAvailable"));
  });

  it("reads the stored day of the shifted Gregorian date under an offset", async () => {
    useAppStore.setState({ hijriDaysOffset: 1 });
    mockStoredDays.set(NOV_24.date, NOV_24);
    mockStoredDays.set(NOV_25.date, NOV_25);
    await renderAt(TODAY);

    expect(await screen.findByText("04:54")).toBeTruthy();
    expect(screen.queryByText("04:55")).toBeNull();
    expect(PrayerTimesDB.getPrayerTimesByDate).not.toHaveBeenCalledWith(NOV_25.date);
  });

  it("reads the day again when the stored days are rewritten", async () => {
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(TODAY);
    expect(await screen.findByText("04:54")).toBeTruthy();

    mockStoredDays.set(NOV_24.date, storedDay(NOV_24.date, nov(24, 4, 50), nov(24, 17, 9)));
    await timesWritten();

    expect(await screen.findByText("04:50")).toBeTruthy();
    expect(screen.getByText("17:09")).toBeTruthy();
    expect(screen.queryByText("04:54")).toBeNull();
  });

  it("shows the times once a day with none stored is written", async () => {
    await renderAt(TODAY);
    expect(await screen.findByText(t("hijriCalendar.fastTimes.notAvailable"))).toBeTruthy();

    mockStoredDays.set(NOV_24.date, NOV_24);
    await timesWritten();

    expect(await screen.findByText("04:54")).toBeTruthy();
    expect(screen.queryByText(t("hijriCalendar.fastTimes.notAvailable"))).toBeNull();
  });

  it("never shows the last fast day's times while the next one is read", async () => {
    mockStoredDays.set(NOV_23.date, NOV_23);
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(TODAY);
    expect(await screen.findByText("04:54")).toBeTruthy();
    const announce = spyAnnounce();

    await userEvent.press(dayButton("Monday", 13, JUMADA_THANI));

    expect(await screen.findByText("04:53")).toBeTruthy();
    expect(screen.queryByText("04:54")).toBeNull();
    expect(announce).toHaveBeenCalledTimes(1);
    const [said] = announce.mock.calls[0];
    expect(said).toContain("04:53");
    expect(said).not.toContain("04:54");
  });

  it("drops a read that lands after another day is picked", async () => {
    let land: (day: DayPrayerTimes) => void = () => {};
    jest
      .mocked(PrayerTimesDB.getPrayerTimesByDate)
      .mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    mockStoredDays.set(NOV_23.date, NOV_23);
    await renderAt(TODAY);

    await userEvent.press(dayButton("Monday", 13, JUMADA_THANI));
    expect(await screen.findByText("04:53")).toBeTruthy();
    await act(async () => land(NOV_24));

    expect(screen.getByText("04:53")).toBeTruthy();
    expect(screen.queryByText("04:54")).toBeNull();
  });

  it("shows no fast times where fasting is not permitted", async () => {
    await renderAt(gregorianOf(1448, DHUL_HIJJAH, 10));

    // The day's detail names the Eid; the coming occasions name it too.
    expect(
      screen.getAllByText(t("hijriCalendar.observances.eidAlAdha")).length
    ).toBeGreaterThanOrEqual(2);
    expect(queryFastTitle()).toBeNull();
    expect(PrayerTimesDB.getPrayerTimesByDate).not.toHaveBeenCalled();
  });

  it("shows no fast times on a day with no fast", async () => {
    await renderAt(TODAY);
    await userEvent.press(dayButton("Wednesday", 1, JUMADA_THANI));

    expect(screen.getByText(t("hijriCalendar.nothingMarked"))).toBeTruthy();
    expect(queryFastTitle()).toBeNull();
  });

  it("shows fast times on an unmarked day of Ramadan", async () => {
    await renderAt(gregorianOf(1448, RAMADAN_MONTH, 2));

    expect(await screen.findByText(t("hijriCalendar.fastTimes.notAvailable"))).toBeTruthy();
    expect(queryFastTitle()).toBeTruthy();
  });

  it("marks the time still to come first on today, and nothing after Maghrib", async () => {
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(nov(24, 4));
    expect(await screen.findByText("04:54")).toBeTruthy();

    expect(fastRow(PRAYER_ID.FAJR).getByText(nextLabel())).toBeTruthy();
    expect(fastRow(PRAYER_ID.MAGHRIB).queryByText(nextLabel())).toBeNull();

    await act(() => clock.set(nov(24, 12)));

    expect(fastRow(PRAYER_ID.FAJR).queryByText(nextLabel())).toBeNull();
    expect(fastRow(PRAYER_ID.MAGHRIB).getByText(nextLabel())).toBeTruthy();

    await act(() => clock.set(nov(24, 18)));

    expect(screen.queryByText(nextLabel())).toBeNull();
  });

  it("draws each row's time at the large cell size", async () => {
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(nov(24, 4));
    expect(await screen.findByText("04:54")).toBeTruthy();

    const large = sizeValuesOf(PRAYER_TIME_CELL_TEXT[PRAYER_TIME_CELL_SIZE.LARGE].time).fontSize;
    for (const { id } of FAST_PRAYERS) {
      const time = fastRow(id).getByText(/\d\d:\d\d/);
      expect(styleOf(time).fontSize).toBe(large);
    }
  });

  it("says each row's time in words on the row itself", async () => {
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(nov(24, 4));
    expect(await screen.findByText("04:54")).toBeTruthy();

    const label = screen.getByTestId(HIJRI_CALENDAR_TEST_ID.FAST_ROW[PRAYER_ID.FAJR]).props
      .accessibilityLabel as string;
    expect(label).toBe(
      [
        t(`prayerTimes.${PRAYER_ID.FAJR}`),
        t("hijriCalendar.fastTimes.begins"),
        nextLabel(),
        "04:54",
      ].reduce((first, second) => t("a11y.join", { first, second }))
    );
  });

  it("says the times in the picked day's announcement, once they are read", async () => {
    const announce = spyAnnounce();
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(gregorianOf(1448, JUMADA_THANI, 12));

    await userEvent.press(dayButton("Tuesday", 14, JUMADA_THANI));
    await screen.findByText("04:54");

    expect(announce).toHaveBeenCalledTimes(1);
    const [said] = announce.mock.calls[0];
    expect(said).toContain(fastTitle());
    expect(said).toContain(
      t("a11y.join", {
        first: t("a11y.join", {
          first: t(`prayerTimes.${PRAYER_ID.FAJR}`),
          second: t("hijriCalendar.fastTimes.begins"),
        }),
        second: "04:54",
      })
    );
  });

  it("says a picked today once, even when Next moves on", async () => {
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(nov(24, 4));
    await userEvent.press(dayButton("Wednesday", 1, JUMADA_THANI));
    const announce = spyAnnounce();

    await userEvent.press(dayButton("Tuesday", 14, JUMADA_THANI));
    expect(await screen.findByText("04:54")).toBeTruthy();
    expect(announce).toHaveBeenCalledTimes(1);

    await act(() => clock.set(nov(24, 12)));

    expect(fastRow(PRAYER_ID.MAGHRIB).getByText(nextLabel())).toBeTruthy();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it("keeps each row of a picked day a stop that says where Next is", async () => {
    mockStoredDays.set(NOV_24.date, NOV_24);
    await renderAt(nov(24, 4));
    await userEvent.press(dayButton("Wednesday", 1, JUMADA_THANI));
    await userEvent.press(dayButton("Tuesday", 14, JUMADA_THANI));
    expect(await screen.findByText("04:54")).toBeTruthy();

    await act(() => clock.set(nov(24, 12)));

    const rowProps = (id: (typeof FAST_PRAYERS)[number]["id"]) =>
      screen.getByTestId(HIJRI_CALENDAR_TEST_ID.FAST_ROW[id]).props;
    expect(rowProps(PRAYER_ID.FAJR).accessible).toBe(true);
    expect(rowProps(PRAYER_ID.FAJR).accessibilityLabel).not.toContain(nextLabel());
    expect(rowProps(PRAYER_ID.MAGHRIB).accessible).toBe(true);
    expect(rowProps(PRAYER_ID.MAGHRIB).accessibilityLabel).toContain(nextLabel());
  });
});

const phaseName = (id: MoonPhaseId) => t(MOON_PHASE_NAME_KEY[id]);
const sightingName = () => t("hijriCalendar.moon.sighting");
const sightingLine = (month: number) =>
  t("hijriCalendar.moon.sightingLine", { month: monthName(month) });
/** A cell's spoken name ends with these parts, in order. */
const endsWith = (...parts: string[]) => new RegExp(`\\. ${parts.map(escapeRegExp).join("\\. ")}$`);
const discOf = (cell: ReturnType<typeof screen.getByRole>) => ({
  disc: within(cell).queryByTestId(MOON_DISC[MOON_GLYPH_VARIANT.DISC].testID, hidden),
  sighting: within(cell).queryByTestId(MOON_DISC[MOON_GLYPH_VARIANT.SIGHTING].testID, hidden),
});

describe("Hijri calendar moon", () => {
  beforeEach(() => {
    mockStoredDays.clear();
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({ weekStartsOn: SUNDAY, useWesternNumerals: true });
  });
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it("ends each cell's name with its phase, and the 29th with the sighting", async () => {
    await renderAt(TODAY);

    expect(dayButton("Wednesday", 1, JUMADA_THANI).props.accessibilityLabel).toMatch(
      endsWith(phaseName(MOON_PHASE.WAXING_CRESCENT))
    );
    expect(dayButton("Tuesday", 14, JUMADA_THANI).props.accessibilityLabel).toMatch(
      endsWith(phaseName(MOON_PHASE.FULL))
    );
    expect(dayButton("Thursday", 16, JUMADA_THANI).props.accessibilityLabel).toMatch(
      endsWith(phaseName(MOON_PHASE.WANING_GIBBOUS))
    );
    expect(dayButton("Wednesday", 29, JUMADA_THANI).props.accessibilityLabel).toMatch(
      endsWith(phaseName(MOON_PHASE.NEW), sightingName())
    );
  });

  it("names the phase and the sighting in Arabic", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    useAppStore.setState({ locale: AppLocale.AR });
    await renderAt(TODAY, { isRTL: true });

    const sighted = screen.getAllByRole("button", {
      name: endsWith(phaseName(MOON_PHASE.NEW), sightingName()),
    });
    expect(sighted).toHaveLength(1);
    expect(sighted[0].props.accessibilityLabel).toMatch(/ 29 /);
    expect(screen.getByRole("button", { selected: true }).props.accessibilityLabel).toMatch(
      endsWith(phaseName(MOON_PHASE.FULL))
    );
  });

  it("draws the dashed sighting disc on the 29th only", async () => {
    await renderAt(TODAY);

    const days = screen.getAllByRole("button", {
      name: new RegExp(` \\d+ ${monthName(JUMADA_THANI)},`),
    });
    expect(days).toHaveLength(29);
    days.forEach((cell, i) => {
      const { disc, sighting } = discOf(cell);
      expect([i + 1, Boolean(disc), Boolean(sighting)]).toEqual([i + 1, i !== 28, i === 28]);
    });
  });

  it("lists the moon phase and the crescent sighting in the legend", async () => {
    await renderAt(TODAY);

    expect(screen.getByText(t("hijriCalendar.legend.moonPhase"))).toBeTruthy();
    expect(screen.getByText(sightingName())).toBeTruthy();
  });

  it("names an ordinary day's phase in its detail, with no sighting row", async () => {
    await renderAt(TODAY);

    expect(screen.getByText(t("hijriCalendar.moon.title"))).toBeTruthy();
    expect(screen.getByText(phaseName(MOON_PHASE.FULL))).toBeTruthy();
    expect(screen.queryByText(t("hijriCalendar.moon.thisEvening"))).toBeNull();
  });

  it("says on the 29th of Dhu al-Hijjah that Muharram begins after the sighting", async () => {
    await renderAt(gregorianOf(1448, DHUL_HIJJAH, 29));

    expect(screen.getByText(phaseName(MOON_PHASE.NEW))).toBeTruthy();
    expect(screen.getByText(t("hijriCalendar.moon.thisEvening"))).toBeTruthy();
    // The legend and the detail's sighting row.
    expect(screen.getAllByText(sightingName())).toHaveLength(2);
    expect(screen.getByText(sightingLine(1))).toBeTruthy();
  });

  it("keeps the moon on the day number the offset shows", async () => {
    useAppStore.setState({ hijriDaysOffset: 1 });
    await renderAt(TODAY);

    expect(dayButton("Tuesday", 29, JUMADA_THANI).props.accessibilityLabel).toMatch(
      new RegExp(`, 8 December${endsWith(phaseName(MOON_PHASE.NEW), sightingName()).source}`)
    );
    expect(dayButton("Tuesday", 15, JUMADA_THANI).props.accessibilityLabel).toMatch(
      endsWith(phaseName(MOON_PHASE.FULL))
    );
  });

  it("backs a not-permitted day's disc with the square, or the cell when selected", async () => {
    await renderAt(gregorianOf(1448, DHUL_HIJJAH, 10));
    /** A day of the month on screen, whatever its weekday. */
    const cellOn = (day: number) =>
      screen.getByRole("button", { name: new RegExp(` ${day} ${monthName(DHUL_HIJJAH)},`) });
    const groundOf = (day: number) =>
      StyleSheet.flatten(within(cellOn(day)).getByTestId(MOON_DISC_PART.GROUND, hidden).props.style)
        .backgroundColor;
    // react-native-svg hands the stroke to native as a processed colour.
    const inkOf = (day: number) =>
      within(cellOn(day)).getByTestId(MOON_DISC_PART.OUTLINE, hidden).props.stroke.payload;
    const ink = (hex: string) => processColor(hex);

    expect(cellOn(10).props.accessibilityState.selected).toBe(true);
    expect([groundOf(10), inkOf(10)]).toEqual([NEDAA_LIGHT.raised.hex, ink(NEDAA_LIGHT.fg.hex)]);
    expect([groundOf(11), inkOf(11)]).toEqual([NEDAA_LIGHT.warn.hex, ink(NEDAA_LIGHT.bg.hex)]);
    expect(inkOf(5)).toBe(ink(NEDAA_LIGHT.fg.hex));
    expect(groundOf(5) ?? "transparent").toBe("transparent");
  });

  it("says the phase once in a picked day's announcement, and the sighting on the 29th", async () => {
    const announce = spyAnnounce();
    await renderAt(TODAY);

    await userEvent.press(dayButton("Wednesday", 1, JUMADA_THANI));

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0][0]).toContain(phaseName(MOON_PHASE.WAXING_CRESCENT));
    expect(announce.mock.calls[0][0]).not.toContain(sightingName());

    await userEvent.press(dayButton("Wednesday", 29, JUMADA_THANI));

    expect(announce).toHaveBeenCalledTimes(2);
    const [said] = announce.mock.calls[1];
    expect(said).toContain(phaseName(MOON_PHASE.NEW));
    expect(said).toContain(sightingName());
    expect(said).toContain(sightingLine(RAJAB));
    expect(said).not.toMatch(/\.\./);
  });
});

const RAMADAN_1449 = { year: 1449, month: RAMADAN_MONTH };
const yearAh = (year: number) => t("hijriCalendar.yearAh", { year: String(year) });
const jumpPanel = () => screen.queryByLabelText(t("a11y.hijriCalendar.jump.panel"));
const yearField = () => screen.getByLabelText(t("hijriCalendar.jump.year"));
const previousYear = () =>
  screen.getByRole("button", { name: t("a11y.hijriCalendar.jump.previousYear") });
const nextYear = () => screen.getByRole("button", { name: t("a11y.hijriCalendar.jump.nextYear") });
/** A month's choice in the panel, by its name; an occasion may share it. */
const monthChoice = (month: number) =>
  within(screen.getByLabelText(t("a11y.hijriCalendar.jump.panel"))).getByRole("button", {
    name: new RegExp(`^${escapeRegExp(monthName(month))}($|, )`),
  });
const yearError = () =>
  t("hijriCalendar.jump.yearError", { from: String(HIJRI_YEAR_MIN), to: String(HIJRI_YEAR_MAX) });
/** True when the caption under the month names this year. */
const showsYear = (year: number) =>
  screen.queryByText(new RegExp(`^${escapeRegExp(yearAh(year))} · `)) !== null;
const openJump = () => userEvent.press(monthTitle(JUMADA_THANI));

describe("Hijri calendar jump panel", () => {
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({ weekStartsOn: SUNDAY, useWesternNumerals: true });
  });
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it("opens from the month title in place of the grid", async () => {
    await renderAt(TODAY);
    expect(monthTitle(JUMADA_THANI).props.accessibilityState).toMatchObject({ expanded: false });
    expect(jumpPanel()).toBeNull();

    await openJump();

    expect(monthTitle(JUMADA_THANI).props.accessibilityState).toMatchObject({ expanded: true });
    expect(jumpPanel()).toBeTruthy();
    expect(screen.queryAllByTestId(HIJRI_CALENDAR_TEST_ID.WEEKDAY)).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /^Tuesday 14 / })).toBeNull();
    expect(yearField().props.value).toBe("1448");
    expect(controlProblems()).toEqual([]);
  });

  it("lists the twelve months, the shown one selected and this month named", async () => {
    await renderAt(TODAY);
    await userEvent.press(screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") }));
    await userEvent.press(monthTitle(RAJAB));

    for (let month = 1; month <= DHUL_HIJJAH; month++) expect(monthChoice(month)).toBeTruthy();
    expect(monthChoice(RAJAB).props.accessibilityState).toMatchObject({ selected: true });
    expect(monthChoice(JUMADA_THANI).props.accessibilityState).toMatchObject({ selected: false });
    expect(monthChoice(JUMADA_THANI).props.accessibilityLabel).toBe(
      t("a11y.join", {
        first: monthName(JUMADA_THANI),
        second: t("a11y.hijriCalendar.jump.currentMonth"),
      })
    );
    expect(monthChoice(RAJAB).props.accessibilityLabel).toBe(monthName(RAJAB));
  });

  it("goes to the chosen month of another year and closes", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockClear();
    await renderAt(TODAY);
    await openJump();

    await userEvent.press(nextYear());
    expect(yearField().props.value).toBe("1449");
    await userEvent.press(monthChoice(RAMADAN_1449.month));

    expect(jumpPanel()).toBeNull();
    expect(monthTitle(RAMADAN_1449.month)).toBeTruthy();
    expect(showsYear(RAMADAN_1449.year)).toBe(true);
    expect(selectedDays()).toHaveLength(0);
    expect(todayAction()).toBeTruthy();
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("goes to a typed year", async () => {
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "1415");
    await userEvent.press(monthChoice(1));

    expect(monthTitle(1)).toBeTruthy();
    expect(showsYear(1415)).toBe(true);
  });

  it("reads a year typed in Arabic-Indic digits", async () => {
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "١٤٢٠");
    await userEvent.press(monthChoice(RAJAB));

    expect(showsYear(1420)).toBe(true);
  });

  it("says a typed year outside the table is out of range, and blocks the months", async () => {
    await renderAt(TODAY);
    await openJump();
    await userEvent.clear(yearField());
    // The clear's blur judges the empty field; the count starts after it.
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();

    await userEvent.type(yearField(), "1520");

    expect(screen.getByText(yearError())).toBeTruthy();
    expect(screen.getByTestId(ERROR_LINE_PART.ICON)).toBeTruthy();
    expect(yearField().props.accessibilityHint).toBe(yearError());
    expect(announce.mock.calls.filter(([said]) => said === yearError())).toHaveLength(1);
    expect(monthChoice(RAMADAN_MONTH).props.accessibilityState).toMatchObject({ disabled: true });

    await userEvent.press(monthChoice(RAMADAN_MONTH));
    expect(jumpPanel()).toBeTruthy();
  });

  it("calls a year with a digit too many out of range, whole", async () => {
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "15000");

    expect(yearField().props.value).toBe("15000");
    expect(screen.getByText(yearError())).toBeTruthy();
    expect(monthChoice(RAMADAN_MONTH).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("outlines the out-of-range field in the warning colour", async () => {
    await renderAt(TODAY);
    await openJump();
    const resting = StyleSheet.flatten(yearField().props.style);

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "1399");

    const invalid = StyleSheet.flatten(yearField().props.style);
    // Tamagui writes a border as its four sides.
    expect(invalid.borderTopColor).toBe(NEDAA_LIGHT.warn.hex);
    expect(invalid.borderTopWidth).toBeGreaterThan(Number(resting.borderTopWidth));
  });

  it("calls an unfinished year out of range once typing ends", async () => {
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "14");

    expect(screen.getByText(yearError())).toBeTruthy();
  });

  it("clears the error when the year is stepped back into the table", async () => {
    await renderAt(TODAY);
    await openJump();
    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "1520");

    await userEvent.press(previousYear());

    expect(screen.queryByText(yearError())).toBeNull();
    expect(yearField().props.value).toBe("1447");
    expect(monthChoice(1).props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("disables the previous year at the table's first year", async () => {
    await renderAt(gregorianOf(HIJRI_YEAR_MIN, 1, 1));
    await userEvent.press(monthTitle(1));

    expect(previousYear().props.accessibilityState).toMatchObject({ disabled: true });
    expect(nextYear().props.accessibilityState).toMatchObject({ disabled: false });
    expect(controlProblems()).toEqual([]);
  });

  it("disables the next year at the table's last year", async () => {
    await renderAt(gregorianOf(HIJRI_YEAR_MAX, DHUL_HIJJAH, 1));
    await userEvent.press(monthTitle(DHUL_HIJJAH));

    expect(nextYear().props.accessibilityState).toMatchObject({ disabled: true });
    expect(previousYear().props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("goes back to today and selects it", async () => {
    await renderAt(TODAY);
    await userEvent.press(screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") }));
    await userEvent.press(monthTitle(RAJAB));

    await userEvent.press(
      screen.getByRole("button", { name: t("hijriCalendar.jump.backToToday") })
    );

    expect(jumpPanel()).toBeNull();
    expect(monthTitle(JUMADA_THANI)).toBeTruthy();
    expect(selectedLabel()).toMatch(new RegExp(`^Tuesday 14 ${monthName(JUMADA_THANI)},`));
  });

  it("offers no way back to today when today is outside the table", async () => {
    await renderAt(gregorianOf(HIJRI_YEAR_MIN - 1, JUMADA_THANI, 1));
    await userEvent.press(monthTitle(1));

    expect(screen.queryByRole("button", { name: t("hijriCalendar.jump.backToToday") })).toBeNull();
  });

  it("closes on the same month and returns focus to the title", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockClear();
    await renderAt(TODAY);
    await openJump();
    await userEvent.press(nextYear());

    await userEvent.press(screen.getByRole("button", { name: t("common.close") }));

    expect(jumpPanel()).toBeNull();
    expect(showsYear(1448)).toBe(true);
    expect(selectedDays()).toHaveLength(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("closes from the title as it opened", async () => {
    await renderAt(TODAY);
    await openJump();

    await openJump();

    expect(jumpPanel()).toBeNull();
    expect(monthTitle(JUMADA_THANI).props.accessibilityState).toMatchObject({ expanded: false });
  });

  it("closes when the header's Today action goes back to today", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockClear();
    await renderAt(TODAY);
    await userEvent.press(screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") }));
    await userEvent.press(monthTitle(RAJAB));

    await userEvent.press(todayAction()!);

    expect(jumpPanel()).toBeNull();
    expect(monthTitle(JUMADA_THANI)).toBeTruthy();
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("follows the shown month from the arrows, without opening again", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockClear();
    await renderAt(TODAY);
    await openJump();
    const panel = jumpPanel();
    const next = () => screen.getByRole("button", { name: t("a11y.hijriCalendar.nextMonth") });

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "1520", { skipBlur: true });
    await userEvent.press(next());

    expect(yearField().props.value).toBe("1448");
    expect(screen.queryByText(yearError())).toBeNull();
    expect(dismiss).toHaveBeenCalled();

    for (let month = RAJAB; month <= DHUL_HIJJAH; month++) await userEvent.press(next());

    expect(yearField().props.value).toBe("1449");
    expect(jumpPanel()).toBe(panel);
  });

  it("takes the first tap on the panel while the keyboard is up", async () => {
    await renderAt(TODAY);
    await openJump();

    let node = yearField().parent;
    while (node && node.props.keyboardShouldPersistTaps === undefined) node = node.parent;

    expect(node).toHaveProp("keyboardShouldPersistTaps", "handled");
  });

  it("goes to a year still being typed, and puts the keyboard away", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockClear();
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "1415", { skipBlur: true });
    await userEvent.press(monthChoice(1));

    expect(showsYear(1415)).toBe(true);
    expect(dismiss).toHaveBeenCalled();
  });

  it("calls an unfinished year out of range on a month press, and stays", async () => {
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "14", { skipBlur: true });
    await userEvent.press(monthChoice(RAMADAN_MONTH));

    expect(jumpPanel()).toBeTruthy();
    expect(screen.getByText(yearError())).toBeTruthy();
  });

  it("calls an unfinished year out of range on a year step, and stays", async () => {
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "14", { skipBlur: true });
    await userEvent.press(nextYear());

    expect(screen.getByText(yearError())).toBeTruthy();
    expect(yearField().props.value).toBe("14");
  });

  it("settles only the text still in the field when typing ends after a step", async () => {
    await renderAt(TODAY);
    await openJump();
    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "1520", { skipBlur: true });

    await userEvent.press(nextYear());
    // The blur that follows the step carries the text from before it.
    await fireEvent(yearField(), "endEditing", { nativeEvent: { text: "1520" } });

    expect(screen.queryByText(yearError())).toBeNull();
    expect(yearField().props.value).toBe("1449");
    expect(monthChoice(1).props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("steps from a year still being typed", async () => {
    await renderAt(TODAY);
    await openJump();

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "1415", { skipBlur: true });
    await userEvent.press(nextYear());

    expect(yearField().props.value).toBe("1416");
  });

  it("names the year field once to a screen reader", async () => {
    await renderAt(TODAY);
    await openJump();

    const caption = screen.getByText(t("hijriCalendar.jump.year"), {
      includeHiddenElements: true,
    });
    expect(caption).toHaveProp("accessibilityElementsHidden", true);
    expect(caption).toHaveProp("importantForAccessibility", "no");
  });

  it("washes the month title while the panel is open", async () => {
    await renderAt(TODAY);
    const closed = styleOf(monthTitle(JUMADA_THANI));

    await openJump();

    const open = styleOf(monthTitle(JUMADA_THANI));
    expect(open.backgroundColor).toBe(NEDAA_LIGHT.pressed.hex);
    expect(closed.backgroundColor).not.toBe(NEDAA_LIGHT.pressed.hex);
    expect(open.minHeight).toBe(closed.minHeight);
    expect(open.minHeight).toBe(64);
  });

  it("lets a long month name wrap inside its choice", async () => {
    await renderAt(TODAY);
    await openJump();

    const name = within(monthChoice(JUMADA_THANI)).getByText(monthName(JUMADA_THANI));
    expect(styleOf(name).fontSize).toBe(fontSizeOf("md"));
    expect(String(styleOf(name).fontFamily)).toMatch(/SemiBold/);
    expect(name.props.numberOfLines).toBeUndefined();
  });

  it("fills each month choice to its row, clear of the today bar", async () => {
    await renderAt(TODAY);
    await openJump();

    for (let month = 1; month <= DHUL_HIJJAH; month++) {
      const chip = styleOf(monthChoice(month));
      expect(chip.flexGrow).toBe(1);
      expect(chip.paddingBottom).toBeGreaterThan(TODAY_BAR.INSET + TODAY_BAR.HEIGHT);
    }
  });

  it("draws the year field as a headline figure on the page's ground", async () => {
    await renderAt(TODAY);
    await openJump();

    const field = styleOf(yearField());
    expect(field.fontSize).toBe(fontSizeOf("headline"));
    expect(String(field.fontFamily)).toMatch(/SemiBold/);
    expect(field.fontVariant).toContain("tabular-nums");
    expect(field.backgroundColor).toBe(NEDAA_LIGHT.bg.hex);
    expect(field.borderTopColor).toBe(NEDAA_LIGHT.muted.hex);
    expect(field.borderTopWidth).toBe(1.5);
  });

  it("writes the panel in Arabic, with the reader's digits", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ useWesternNumerals: false });
    await renderAt(TODAY, { isRTL: true });

    await userEvent.press(monthTitle(JUMADA_THANI));

    expect(yearField().props.value).toBe("١٤٤٨");
    expect(monthChoice(RAMADAN_MONTH)).toBeTruthy();
    expect(screen.getAllByText("٩").length).toBeGreaterThan(0);
    expect(controlProblems()).toEqual([]);

    await userEvent.clear(yearField());
    await userEvent.type(yearField(), "١٥٢٠");
    expect(
      screen.getByText(t("hijriCalendar.jump.yearError", { from: "١٤٠٠", to: "١٥٠٠" }))
    ).toBeTruthy();
  });
});

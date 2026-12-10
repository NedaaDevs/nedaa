import { StyleSheet, Text } from "react-native";
import { format } from "date-fns";
import { useLocalSearchParams, usePathname } from "expo-router";
import { userEvent, within } from "@testing-library/react-native";
import { act, renderRouter, screen } from "expo-router/testing-library";
import { formatInTimeZone } from "date-fns-tz";

import {
  ComingOccasions,
  DAY_FORMAT,
  OCCASIONS_PART,
  OCCASIONS_SURFACE,
  TodayOccasion,
} from "@/components/hijri/ComingOccasions";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HIJRI_YEAR_MAX } from "@/constants/Hijri";
import {
  HIJRI_CALENDAR_PARAM,
  HIJRI_CALENDAR_SECTION,
  OCCASION_ROW_MIN_HEIGHT,
} from "@/constants/HijriCalendar";
import { IMPORTANT_DAYS, type ImportantDayDef } from "@/constants/ImportantDays";
import { AppLocale, AppMode, TextSize } from "@/enums/app";
import i18n, { I18N_NAMESPACE } from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import config from "../../../../tamagui.config";
import { controlProblems } from "@/test-helpers/controls";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";
import { getDateLocale } from "@/utils/date";
import { localizeDigits } from "@/utils/digits";
import { hijriDateParams } from "@/utils/hijriConverter";
import type { UpcomingImportantDay, upcomingImportantDays } from "@/utils/importantDays";

type UpcomingArgs = Parameters<typeof upcomingImportantDays>[0];

// The registry math has its own tests; here the list is whatever the day holds.
const mockUpcoming = jest.fn((_args: UpcomingArgs): UpcomingImportantDay[] => []);
jest.mock("@/utils/importantDays", () => ({
  upcomingImportantDays: (args: UpcomingArgs) => mockUpcoming(args),
}));

const t = i18n.t.bind(i18n);
const TZ = "Asia/Riyadh";
const HIJRI_YEAR = 1448;
const GREGORIAN = new Date(2027, 1, 8);
const [FIRST, SECOND, THIRD] = IMPORTANT_DAYS;

const occasion = (
  def: ImportantDayDef,
  daysRemaining: number,
  hijriYear = HIJRI_YEAR
): UpcomingImportantDay => ({ ...def, hijriYear, daysRemaining, expectedGregorian: GREGORIAN });

const digits = (text: string) =>
  localizeDigits(
    text,
    useAppStore.getState().locale,
    usePreferencesStore.getState().useWesternNumerals
  );

/** The month's name as written after a day number, else its plain name. */
const monthInDate = (month: number): string =>
  i18n.getResource(useAppStore.getState().locale, I18N_NAMESPACE, "hijriMonthsInDate")?.[
    month - 1
  ] ?? t(`hijriMonths.${month - 1}`);

const hijriLine = (def: ImportantDayDef, year: string) =>
  t("hijriConverter.dateLine", {
    day: digits(String(def.hijriDay)),
    month: monthInDate(def.hijriMonth),
    year,
  });

const gregorianLine = () =>
  digits(
    format(GREGORIAN, "d MMMM yyyy", { locale: getDateLocale(useAppStore.getState().locale) })
  );

/** The one line a screen reader speaks for a row. */
const labelOf = (def: ImportantDayDef, remaining: string) =>
  [t(def.i18nKey), hijriLine(def, digits(String(HIJRI_YEAR))), gregorianLine(), remaining].reduce(
    (first, second) => t("a11y.join", { first, second })
  );

const inDays = (count: number) => t("importantDays.inDays", { count });

/** The countdown's drawn texts, in order, from its own test id. */
const drawnCountdown = (row: ReturnType<typeof screen.getByRole>) =>
  within(within(row).getByTestId(OCCASIONS_PART.COUNTDOWN))
    .getAllByText(/./)
    .map((node) => node.props.children);

/** A figure drawn with digits alone. */
const NUMBER_ONLY = /^[0-9٠-٩]+$/;

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;
const Params = () => <Text testID="params">{JSON.stringify(useLocalSearchParams())}</Text>;

const onOpen = jest.fn();

const renderOn = (
  surface: (typeof OCCASIONS_SURFACE)[keyof typeof OCCASIONS_SURFACE],
  isRTL = false
) =>
  renderRouter(
    {
      [BACK_DESTINATION.HOME.route]: () => (
        <>
          {surface === OCCASIONS_SURFACE.TODAY ? (
            <ComingOccasions surface={surface} />
          ) : (
            <ComingOccasions surface={surface} onOpen={onOpen} />
          )}
          <Pathname />
        </>
      ),
      [BACK_DESTINATION.HIJRI_CALENDAR.route]: () => (
        <>
          <Pathname />
          <Params />
        </>
      ),
    },
    {
      initialUrl: BACK_DESTINATION.HOME.href as string,
      wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
    }
  );

const renderToday = (isRTL = false) => renderOn(OCCASIONS_SURFACE.TODAY, isRTL);

const renderTodayRow = () =>
  renderRouter(
    {
      [BACK_DESTINATION.HOME.route]: () => (
        <>
          <TodayOccasion />
          <Pathname />
        </>
      ),
      [BACK_DESTINATION.HIJRI_CALENDAR.route]: () => (
        <>
          <Pathname />
          <Params />
        </>
      ),
    },
    {
      initialUrl: BACK_DESTINATION.HOME.href as string,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

/** The heading's size, which is the label size a farther count is drawn at. */
const labelSize = () =>
  StyleSheet.flatten(screen.getByRole("header", { name: t("importantDays.upcoming") }).props.style)
    .fontSize;

const INK = config.themes.light.fg.val;
const renderCalendar = (isRTL = false) => renderOn(OCCASIONS_SURFACE.CALENDAR, isRTL);

const calendarLink = () =>
  screen.getByRole("button", { name: t("a11y.importantDays.calendarLink") });

const useArabic = async (useWesternNumerals = false) => {
  await act(() => i18n.changeLanguage(AppLocale.AR));
  useAppStore.setState({ locale: AppLocale.AR });
  usePreferencesStore.setState({ useWesternNumerals });
};

const press = (element: Parameters<ReturnType<typeof userEvent.setup>["press"]>[0]) =>
  userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(element);

describe("ComingOccasions", () => {
  beforeEach(async () => {
    jest.useFakeTimers({ now: new Date("2026-09-23T09:00:00.000Z") });
    mockUpcoming.mockReset();
    onOpen.mockReset();
    mockUpcoming.mockReturnValue(IMPORTANT_DAYS.map((def, index) => occasion(def, 40 + index)));
    await act(() => i18n.changeLanguage(AppLocale.EN));
    useAppStore.setState({ mode: AppMode.LIGHT, locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({ useWesternNumerals: false, textSize: TextSize.DEFAULT });
    useLocationStore.setState({
      locationDetails: { ...useLocationStore.getState().locationDetails, timezone: TZ },
    });
  });
  afterEach(() => jest.useRealTimers());

  describe("on Today", () => {
    it("heads the card and lists the nearest two, each one button", async () => {
      await renderToday();

      expect(screen.getByRole("header", { name: t("importantDays.upcoming") })).toBeTruthy();
      const first = screen.getByRole("button", { name: labelOf(FIRST, inDays(40)) });
      expect(within(first).getByText(t(FIRST.i18nKey))).toBeTruthy();
      expect(
        within(first).getByText(
          `${hijriLine(FIRST, t("hijriCalendar.yearAh", { year: "1448" }))} · ${gregorianLine()}`
        )
      ).toBeTruthy();
      expect(drawnCountdown(first)).toEqual(["in", "40", "days"]);
      expect(screen.getByRole("button", { name: labelOf(SECOND, inDays(41)) })).toBeTruthy();
      expect(screen.queryByRole("button", { name: labelOf(THIRD, inDays(42)) })).toBeNull();
    });

    it("links to the calendar, scrolled to every occasion", async () => {
      await renderToday();

      expect(within(calendarLink()).getByText(t("importantDays.calendarLink"))).toBeTruthy();
      expect(calendarLink().props.accessibilityHint).toBe(
        t("a11y.opens", { name: t("hijriCalendar.title") })
      );
      await press(calendarLink());

      expect(screen.getByTestId("pathname")).toHaveTextContent(
        normalizeRoutePath(BACK_DESTINATION.HIJRI_CALENDAR.href)
      );
      expect(JSON.parse(String(screen.getByTestId("params").props.children))).toEqual({
        [HIJRI_CALENDAR_PARAM.SECTION]: HIJRI_CALENDAR_SECTION.OCCASIONS,
      });
    });

    it("opens the calendar on the occasion's date from its row", async () => {
      await renderToday();
      const row = screen.getByRole("button", { name: labelOf(FIRST, inDays(40)) });
      expect(row.props.accessibilityHint).toBe(t("a11y.importantDays.showOnCalendar"));

      await press(row);

      expect(screen.getByTestId("pathname")).toHaveTextContent(
        normalizeRoutePath(BACK_DESTINATION.HIJRI_CALENDAR.href)
      );
      expect(JSON.parse(String(screen.getByTestId("params").props.children))).toEqual(
        hijriDateParams({ year: HIJRI_YEAR, month: FIRST.hijriMonth, day: FIRST.hijriDay })
      );
    });

    it.each([false, true])("points the link's chevron onward (rtl: %s)", async (isRTL) => {
      await renderToday(isRTL);

      expect(
        screen.getByTestId(isRTL ? OCCASIONS_PART.CHEVRON_LEFT : OCCASIONS_PART.CHEVRON_RIGHT, {
          includeHiddenElements: true,
        })
      ).toBeTruthy();
    });

    it("leaves today's occasion to its own row and lists the next two", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 0), occasion(SECOND, 5), occasion(THIRD, 9)]);
      await renderToday();

      expect(screen.queryByText(t(FIRST.i18nKey))).toBeNull();
      expect(screen.getByRole("button", { name: labelOf(SECOND, inDays(5)) })).toBeTruthy();
      expect(screen.getByRole("button", { name: labelOf(THIRD, inDays(9)) })).toBeTruthy();
    });

    it("hides itself, heading and link too, when none remains", async () => {
      mockUpcoming.mockReturnValue([]);
      await renderToday();

      expect(screen.queryByRole("header", { name: t("importantDays.upcoming") })).toBeNull();
      expect(
        screen.queryByRole("button", { name: t("a11y.importantDays.calendarLink") })
      ).toBeNull();
    });

    it("gives every control a role, a name and a 44pt target", async () => {
      await renderToday();

      expect(controlProblems()).toEqual([]);
    });
  });

  describe("today's occasion row", () => {
    it("names today's occasion and opens its date on the calendar", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 0), occasion(SECOND, 5)]);
      await renderTodayRow();

      const row = screen.getByRole("button", { name: labelOf(FIRST, t("importantDays.today")) });
      expect(within(row).getByText(t(FIRST.i18nKey))).toBeTruthy();
      expect(screen.queryByText(t(SECOND.i18nKey))).toBeNull();
      expect(row.props.accessibilityHint).toBe(t("a11y.importantDays.showOnCalendar"));
      expect(controlProblems()).toEqual([]);

      await press(row);

      expect(screen.getByTestId("pathname")).toHaveTextContent(
        normalizeRoutePath(BACK_DESTINATION.HIJRI_CALENDAR.href)
      );
      expect(JSON.parse(String(screen.getByTestId("params").props.children))).toEqual(
        hijriDateParams({ year: HIJRI_YEAR, month: FIRST.hijriMonth, day: FIRST.hijriDay })
      );
    });

    // The calendar draws the same occasion on its day, so the two must match.
    it("draws today's row as the calendar's row, with the Today chip", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 0)]);
      await renderTodayRow();

      const row = screen.getByTestId(OCCASIONS_PART.TODAY_ROW);
      expect(within(row).getByTestId(OCCASIONS_PART.CHIP)).toHaveTextContent(
        t("importantDays.today")
      );
      const yearAh = t("hijriCalendar.yearAh", { year: digits(String(HIJRI_YEAR)) });
      expect(
        within(row).getByText(`${hijriLine(FIRST, yearAh)} · ${gregorianLine()}`)
      ).toBeTruthy();
      expect(StyleSheet.flatten(row.props.style).minHeight).toBeGreaterThanOrEqual(
        OCCASION_ROW_MIN_HEIGHT
      );
    });

    it("gives each occasion that falls today its own row", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 0), occasion(SECOND, 0), occasion(THIRD, 3)]);
      await renderTodayRow();

      expect(screen.getAllByTestId(OCCASIONS_PART.TODAY_ROW)).toHaveLength(2);
      [FIRST, SECOND].forEach((def) =>
        expect(
          screen.getByRole("button", { name: labelOf(def, t("importantDays.today")) })
        ).toBeTruthy()
      );
      expect(screen.queryByText(t(THIRD.i18nKey))).toBeNull();
    });

    it("draws nothing when no occasion falls today", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 1), occasion(SECOND, 5)]);
      await renderTodayRow();

      expect(screen.queryByTestId(OCCASIONS_PART.TODAY_ROW)).toBeNull();
    });
  });

  describe("on the calendar", () => {
    it("lists every occasion, with no link", async () => {
      await renderCalendar();

      IMPORTANT_DAYS.forEach((def, index) =>
        expect(screen.getByRole("button", { name: labelOf(def, inDays(40 + index)) })).toBeTruthy()
      );
      expect(
        screen.queryByRole("button", { name: t("a11y.importantDays.calendarLink") })
      ).toBeNull();
    });

    it("hands the occasion's date to the calendar from its row", async () => {
      await renderCalendar();
      const row = screen.getByRole("button", { name: labelOf(SECOND, inDays(41)) });
      expect(row.props.accessibilityHint).toBe(t("a11y.importantDays.showAbove"));

      await press(row);

      expect(onOpen).toHaveBeenCalledWith({
        year: HIJRI_YEAR,
        month: SECOND.hijriMonth,
        day: SECOND.hijriDay,
      });
      expect(screen.getByTestId("pathname")).toHaveTextContent(
        normalizeRoutePath(BACK_DESTINATION.HOME.href)
      );
    });

    it("leaves out an occasion past the table's last year", async () => {
      mockUpcoming.mockReturnValue([
        occasion(FIRST, 40),
        occasion(SECOND, 300, HIJRI_YEAR_MAX + 1),
      ]);
      await renderCalendar();

      expect(screen.getByText(t(FIRST.i18nKey))).toBeTruthy();
      expect(screen.queryByText(t(SECOND.i18nKey))).toBeNull();
    });

    it("gives every row at least 60pt", async () => {
      await renderCalendar();

      const row = screen.getByRole("button", { name: labelOf(FIRST, inDays(40)) });
      expect(StyleSheet.flatten(row.props.style).minHeight).toBeGreaterThanOrEqual(
        OCCASION_ROW_MIN_HEIGHT
      );
      expect(controlProblems()).toEqual([]);
    });
  });

  describe("countdown", () => {
    it("words today and tomorrow in a chip instead of counting them", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 0), occasion(SECOND, 1)]);
      await renderCalendar();

      const today = screen.getByRole("button", {
        name: labelOf(FIRST, t("importantDays.today")),
      });
      const tomorrow = screen.getByRole("button", {
        name: labelOf(SECOND, t("importantDays.tomorrow")),
      });
      expect(within(today).getByTestId(OCCASIONS_PART.CHIP)).toHaveTextContent(
        t("importantDays.today")
      );
      expect(within(tomorrow).getByTestId(OCCASIONS_PART.CHIP)).toHaveTextContent(
        t("importantDays.tomorrow")
      );
      expect(within(today).queryByText(NUMBER_ONLY)).toBeNull();
    });

    // Arabic names two with the dual alone; a numeral before it is wrong.
    it("says two days in Arabic with the dual word and no numeral", async () => {
      await useArabic();
      mockUpcoming.mockReturnValue([occasion(FIRST, 2)]);
      await renderCalendar(true);

      const row = screen.getByRole("button", { name: labelOf(FIRST, inDays(2)) });
      expect(drawnCountdown(row)).toEqual(["بعد يومين"]);
      // Drawn as the word in ink at label size, with no chip.
      expect(within(row).getByText("بعد يومين")).toHaveStyle({
        fontSize: labelSize(),
        color: INK,
      });
      expect(within(row).queryByText(NUMBER_ONLY)).toBeNull();
      expect(within(row).queryByTestId(OCCASIONS_PART.CHIP)).toBeNull();
    });

    it.each([
      [3, "أيام"],
      [11, "يومًا"],
      [100, "يوم"],
    ])("counts %i days in Arabic with its plural form", async (count, unit) => {
      await useArabic();
      mockUpcoming.mockReturnValue([occasion(FIRST, count)]);
      await renderCalendar(true);

      const row = screen.getByRole("button", { name: labelOf(FIRST, inDays(count)) });
      expect(drawnCountdown(row)).toEqual(["بعد", digits(String(count)), unit]);
    });

    // A farther count is quiet so it does not compete with the next prayer.
    it("draws a farther count's number in ink at label size", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 40)]);
      await renderCalendar();

      const row = screen.getByRole("button", { name: labelOf(FIRST, inDays(40)) });
      expect(within(row).getByText("40")).toHaveStyle({ fontSize: labelSize(), color: INK });
    });

    // Urdu writes its word after the number; the sentence keeps that order.
    it("keeps each language's own word order around the number", async () => {
      await act(() => i18n.changeLanguage(AppLocale.UR));
      useAppStore.setState({ locale: AppLocale.UR });
      mockUpcoming.mockReturnValue([occasion(FIRST, 5)]);
      await renderCalendar(true);

      const row = screen.getByRole("button", { name: labelOf(FIRST, inDays(5)) });
      expect(drawnCountdown(row)).toEqual([digits("5"), "دن میں"]);
    });

    it("counts two days with a number where the language has no dual", async () => {
      mockUpcoming.mockReturnValue([occasion(FIRST, 2)]);
      await renderCalendar();

      const row = screen.getByRole("button", { name: labelOf(FIRST, inDays(2)) });
      expect(within(row).getByText("2")).toBeTruthy();
    });

    it("redraws its digits when the numeral preference changes", async () => {
      await useArabic();
      mockUpcoming.mockReturnValue([occasion(FIRST, 42)]);
      await renderCalendar(true);
      expect(screen.getByText("٤٢")).toBeTruthy();

      await act(() => usePreferencesStore.setState({ useWesternNumerals: true }));

      expect(screen.getByText("42")).toBeTruthy();
    });
  });

  describe("the day", () => {
    it("asks for the location's day with the user's Hijri correction", async () => {
      useAppStore.setState({ hijriDaysOffset: -1 });
      await renderToday();

      const [args] = mockUpcoming.mock.lastCall ?? [];
      expect(args).toMatchObject({ timezone: TZ, hijriDaysOffset: -1 });
      expect(args?.now && formatInTimeZone(args.now, TZ, DAY_FORMAT)).toBe("2026-09-23");
    });

    // 20:58 UTC is 23:58 in Riyadh: one tick stays in the day, the next turns it.
    it("reads the list again when the day turns, not on each minute", async () => {
      jest.setSystemTime(new Date("2026-09-23T20:58:00.000Z"));
      await renderToday();
      const calls = mockUpcoming.mock.calls.length;

      await act(() => jest.advanceTimersByTime(60_000));
      expect(mockUpcoming).toHaveBeenCalledTimes(calls);

      await act(() => jest.advanceTimersByTime(60_000));
      expect(mockUpcoming).toHaveBeenCalledTimes(calls + 1);
      const [args] = mockUpcoming.mock.lastCall ?? [];
      expect(args?.now && formatInTimeZone(args.now, TZ, DAY_FORMAT)).toBe("2026-09-24");
    });
  });
});

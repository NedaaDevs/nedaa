// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import HijriConverter from "@/app/hijri-converter";
import { AccessibilityInfo, Text } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, usePathname } from "expo-router";
import { act, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { format } from "date-fns";

import { A11Y_ACTION } from "@/constants/Accessibility";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HIJRI_MONTHS_PER_YEAR, HIJRI_YEAR_MAX, HIJRI_YEAR_MIN } from "@/constants/Hijri";
import { HIJRI_CONVERTER_TEST_ID } from "@/constants/HijriConverter";
import { AppLocale } from "@/enums/app";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import i18n, { I18N_NAMESPACE } from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { controlProblems } from "@/test-helpers/controls";
import { gregorianOf, hijriCalendarModel } from "@/test-helpers/hijriCalendarModel";
import { hijriDateUrl, routesNamed } from "@/test-helpers/hijriDateRoute";
import { ThemeProvider } from "@/test-helpers/theme";
import { hijriDateParams } from "@/utils/hijriConverter";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
// hijri-native is a native module; the model gives every month a fixed length.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

const t = i18n.t.bind(i18n);
const JUMADA_THANI = 6;
const RAJAB = 7;
const SHABAN = 8;

/** 14 Jumada al-Thani 1448, Tuesday 24 November 2026, at noon in the host's zone. */
const TODAY = gregorianOf(1448, JUMADA_THANI, 14);
/** The fixtures are noon in the host's zone, so the store's zone is set to it. */
const HOST_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;
const Params = () => <Text testID="params">{JSON.stringify(useLocalSearchParams())}</Text>;

const renderAt = (now: Date, { url = BACK_DESTINATION.HIJRI_CONVERTER.href as string } = {}) =>
  renderRouter(
    {
      [BACK_DESTINATION.HIJRI_CONVERTER.route]: () => <HijriConverter />,
      [BACK_DESTINATION.TOOLS.route]: () => null,
      [BACK_DESTINATION.HIJRI_CALENDAR.route]: () => (
        <>
          <Pathname />
          <Params />
        </>
      ),
    },
    {
      initialUrl: url,
      wrapper: ({ children }) => (
        <ThemeProvider>
          <SimulatedClockContext value={now}>{children}</SimulatedClockContext>
        </ThemeProvider>
      ),
    }
  );

const inDate = (month: number) =>
  (i18n.getResource(i18n.language, I18N_NAMESPACE, "hijriMonthsInDate") as string[])[month - 1];
const hijriLine = (day: number, month: number, year: number) =>
  t("hijriConverter.dateLine", {
    day: String(day),
    month: inDate(month),
    year: t("hijriCalendar.yearAh", { year: String(year) }),
  });

const column = (name: string) => screen.getByRole("adjustable", { name: t(name) });
const valueOf = (name: string) => column(name).props.accessibilityValue;
const step = (name: string, actionName: string) =>
  act(() => column(name).props.onAccessibilityAction({ nativeEvent: { actionName } }));
const direction = (name: string) => screen.getByRole("radio", { name: t(name) });
const copyButton = () => screen.getByRole("button", { name: t("hijriConverter.a11y.copy") });

describe("Hijri date converter", () => {
  const stored = useLocationStore.getState().locationDetails;
  beforeEach(() => {
    useLocationStore.setState({ locationDetails: { ...stored, timezone: HOST_ZONE } });
    useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({ useWesternNumerals: true });
    jest.mocked(Clipboard.setStringAsync).mockClear();
  });
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));
  afterAll(() => useLocationStore.setState({ locationDetails: stored }));

  it("opens on today's Hijri date and gives its Gregorian day", async () => {
    await renderAt(TODAY);

    expect(screen.getByRole("header", { name: t("tools.hijriConverter.title") })).toBeTruthy();
    expect(direction("hijriConverter.hijriToGregorian").props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(valueOf("hijriConverter.day")).toMatchObject({ now: 14, min: 1, max: 29 });
    expect(valueOf("hijriConverter.month")).toMatchObject({
      now: JUMADA_THANI,
      text: t(`hijriMonths.${JUMADA_THANI - 1}`),
    });
    expect(valueOf("hijriConverter.year")).toMatchObject({ now: 1448 });
    expect(screen.getByText("Tuesday 24 November 2026")).toBeTruthy();
    expect(screen.getByText(hijriLine(14, JUMADA_THANI, 1448))).toBeTruthy();
    expect(screen.getByText(t("hijriCalendar.sighting"))).toBeTruthy();
    expect(controlProblems()).toEqual([]);
  });

  it("opens on the date the route carries", async () => {
    await renderAt(TODAY, {
      url: hijriDateUrl(BACK_DESTINATION.HIJRI_CONVERTER.href, {
        year: 1448,
        month: RAJAB,
        day: 1,
      }),
    });

    expect(valueOf("hijriConverter.month")).toMatchObject({ now: RAJAB });
    expect(valueOf("hijriConverter.day")).toMatchObject({ now: 1 });
    expect(screen.getByText("Thursday 10 December 2026")).toBeTruthy();
  });

  it("comes round from the month's last day to its first", async () => {
    await renderAt(TODAY, {
      url: hijriDateUrl(BACK_DESTINATION.HIJRI_CONVERTER.href, {
        year: 1448,
        month: JUMADA_THANI,
        day: 29,
      }),
    });

    await step("hijriConverter.day", A11Y_ACTION.INCREMENT);

    expect(valueOf("hijriConverter.day")).toMatchObject({ now: 1 });
    expect(screen.getByText("Wednesday 11 November 2026")).toBeTruthy();
  });

  it("moves a 30th to a shorter month's last day and says how long the month is", async () => {
    await renderAt(TODAY, {
      url: hijriDateUrl(BACK_DESTINATION.HIJRI_CONVERTER.href, {
        year: 1448,
        month: RAJAB,
        day: 30,
      }),
    });
    const note = t("hijriConverter.monthDays", { count: 29 });
    expect(screen.queryByText(note)).toBeNull();

    await step("hijriConverter.month", A11Y_ACTION.INCREMENT);

    expect(valueOf("hijriConverter.month")).toMatchObject({ now: SHABAN });
    expect(valueOf("hijriConverter.day")).toMatchObject({ now: 29, max: 29 });
    expect(screen.getByText(note)).toBeTruthy();

    await step("hijriConverter.day", A11Y_ACTION.DECREMENT);
    expect(screen.queryByText(note)).toBeNull();
  });

  it("turns a Gregorian date into the Hijri date", async () => {
    await renderAt(TODAY);

    await userEvent.press(direction("hijriConverter.gregorianToHijri"));

    expect(valueOf("hijriConverter.day")).toMatchObject({ now: 24, max: 30 });
    expect(valueOf("hijriConverter.month")).toMatchObject({ now: 11, text: "November" });
    expect(valueOf("hijriConverter.year")).toMatchObject({ now: 2026 });
    expect(screen.getByText(`Tuesday ${hijriLine(14, JUMADA_THANI, 1448)}`)).toBeTruthy();
    expect(screen.getByText("24 November 2026")).toBeTruthy();
  });

  it("says a Gregorian date before the table is outside it, and offers no copy", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    const first = gregorianOf(HIJRI_YEAR_MIN, 1, 1);
    await renderAt(new Date(first.getFullYear(), first.getMonth(), first.getDate() - 1, 12));

    await userEvent.press(direction("hijriConverter.gregorianToHijri"));

    expect(screen.getByTestId(HIJRI_CONVERTER_TEST_ID.OUT_OF_RANGE)).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("hijriConverter.a11y.copy") })).toBeNull();
    // The sighting caveat is about a converted date, so it waits for one.
    expect(screen.queryByText(t("hijriCalendar.sighting"))).toBeNull();
    expect(announce).toHaveBeenCalledWith(
      expect.stringContaining(t("hijriConverter.outOfRange", { first: "", last: "" }).slice(0, 20))
    );
  });

  it("gives the read-out form of the Hijri line under a Gregorian result", async () => {
    await renderAt(TODAY);

    expect(screen.getByText(hijriLine(14, JUMADA_THANI, 1448)).props.accessibilityLabel).toBe(
      t("hijriConverter.dateLine", {
        day: "14",
        month: inDate(JUMADA_THANI),
        year: t("a11y.hijriCalendar.yearAh", { year: "1448" }),
      })
    );
  });

  it.each([
    ["first", () => gregorianOf(HIJRI_YEAR_MIN, 1, 1)],
    [
      "last",
      () =>
        gregorianOf(
          HIJRI_YEAR_MAX,
          HIJRI_MONTHS_PER_YEAR,
          hijriCalendarModel.getDaysInMonth(HIJRI_MONTHS_PER_YEAR, HIJRI_YEAR_MAX)
        ),
    ],
  ])("converts the table's %s Gregorian day", async (_end, day) => {
    await renderAt(day());

    await userEvent.press(direction("hijriConverter.gregorianToHijri"));

    expect(screen.getByTestId(HIJRI_CONVERTER_TEST_ID.RESULT)).toBeTruthy();
    expect(screen.queryByTestId(HIJRI_CONVERTER_TEST_ID.OUT_OF_RANGE)).toBeNull();
  });

  it("forgets a copy once the date is stepped away and back", async () => {
    await renderAt(TODAY);
    await userEvent.press(copyButton());
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();

    await step("hijriConverter.day", A11Y_ACTION.INCREMENT);
    await step("hijriConverter.day", A11Y_ACTION.DECREMENT);

    expect(screen.queryByText(t("hijriConverter.copied"))).toBeNull();
    expect(announce).not.toHaveBeenCalledWith(
      t("hijriConverter.a11y.copied", { date: "Tuesday 24 November 2026" })
    );
  });

  it("forgets a copy and a moved day when the direction goes there and back", async () => {
    await renderAt(TODAY, {
      url: hijriDateUrl(BACK_DESTINATION.HIJRI_CONVERTER.href, {
        year: 1448,
        month: RAJAB,
        day: 30,
      }),
    });
    await step("hijriConverter.month", A11Y_ACTION.INCREMENT);
    const note = t("hijriConverter.monthDays", { count: 29 });
    expect(screen.getByText(note)).toBeTruthy();
    await userEvent.press(copyButton());
    expect(screen.getByText(t("hijriConverter.copied"))).toBeTruthy();

    await userEvent.press(direction("hijriConverter.gregorianToHijri"));
    await userEvent.press(direction("hijriConverter.hijriToGregorian"));

    expect(screen.queryByText(t("hijriConverter.copied"))).toBeNull();
    expect(screen.queryByText(note)).toBeNull();
  });

  it("copies the result, confirms it, and offers the copy again after a change", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    await renderAt(TODAY);

    await userEvent.press(copyButton());

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith("Tuesday 24 November 2026");
    expect(screen.getByText(t("hijriConverter.copied"))).toBeTruthy();
    expect(announce).toHaveBeenCalledWith(
      t("hijriConverter.a11y.copied", { date: "Tuesday 24 November 2026" })
    );

    await step("hijriConverter.day", A11Y_ACTION.INCREMENT);
    expect(screen.queryByText(t("hijriConverter.copied"))).toBeNull();
    expect(copyButton()).toBeTruthy();
  });

  /** A clipboard write that settles only when the test says. */
  const heldCopy = () => {
    let settle: (ok: boolean) => void = () => {};
    jest
      .mocked(Clipboard.setStringAsync)
      .mockReturnValueOnce(new Promise<boolean>((resolve) => (settle = resolve)));
    return (ok: boolean) => act(async () => settle(ok));
  };

  it("drops a copy that settles after the date went away and came back", async () => {
    await renderAt(TODAY);
    const settle = heldCopy();
    await userEvent.press(copyButton());

    await step("hijriConverter.day", A11Y_ACTION.INCREMENT);
    await step("hijriConverter.day", A11Y_ACTION.DECREMENT);
    await settle(true);

    expect(screen.queryByText(t("hijriConverter.copied"))).toBeNull();
  });

  it("shows the outcome of the latest of two overlapping copies", async () => {
    await renderAt(TODAY);
    const settleFirst = heldCopy();
    await userEvent.press(copyButton());
    const settleSecond = heldCopy();
    await userEvent.press(copyButton());

    await settleSecond(true);
    await settleFirst(false);

    expect(screen.getByText(t("hijriConverter.copied"))).toBeTruthy();
    expect(screen.queryByText(t("hijriConverter.copyFailed"))).toBeNull();
  });

  it("says when the date cannot be copied", async () => {
    jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error("no clipboard"));
    await renderAt(TODAY);

    await userEvent.press(copyButton());

    expect(screen.getByText(t("hijriConverter.copyFailed"))).toBeTruthy();
    expect(screen.queryByText(t("hijriConverter.copied"))).toBeNull();
  });

  it("gives one range, with the adjustment, to both directions and the range text", async () => {
    useAppStore.setState({ hijriDaysOffset: 1 });
    const first = gregorianOf(HIJRI_YEAR_MIN, 1, 1);
    const last = gregorianOf(
      HIJRI_YEAR_MAX,
      HIJRI_MONTHS_PER_YEAR,
      hijriCalendarModel.getDaysInMonth(HIJRI_MONTHS_PER_YEAR, HIJRI_YEAR_MAX)
    );
    const dayBefore = new Date(last.getFullYear(), last.getMonth(), last.getDate() - 1, 12);
    const rangeText = t("hijriConverter.outOfRange", {
      first: format(first, "d MMMM yyyy"),
      last: format(dayBefore, "d MMMM yyyy"),
    });
    // 1 Muharram of the first year, shown a day ahead, falls before the table.
    await renderAt(TODAY, {
      url: hijriDateUrl(BACK_DESTINATION.HIJRI_CONVERTER.href, {
        year: HIJRI_YEAR_MIN,
        month: 1,
        day: 1,
      }),
    });

    expect(screen.getByTestId(HIJRI_CONVERTER_TEST_ID.OUT_OF_RANGE)).toBeTruthy();
    expect(screen.getByText(rangeText)).toBeTruthy();
  });

  // Each end day's shown Hijri date falls a year outside the table.
  it.each([
    [
      "last",
      1,
      () =>
        gregorianOf(
          HIJRI_YEAR_MAX,
          HIJRI_MONTHS_PER_YEAR,
          hijriCalendarModel.getDaysInMonth(HIJRI_MONTHS_PER_YEAR, HIJRI_YEAR_MAX)
        ),
    ],
    ["first", -1, () => gregorianOf(HIJRI_YEAR_MIN, 1, 1)],
  ])(
    "puts the table's %s Gregorian day out of range under an offset of %i",
    async (_end, offset, day) => {
      useAppStore.setState({ hijriDaysOffset: offset });
      await renderAt(day());

      await userEvent.press(direction("hijriConverter.gregorianToHijri"));

      expect(screen.getByTestId(HIJRI_CONVERTER_TEST_ID.OUT_OF_RANGE)).toBeTruthy();
      expect(screen.queryByTestId(HIJRI_CONVERTER_TEST_ID.RESULT)).toBeNull();
    }
  );

  it("applies the adjustment in both directions and says so", async () => {
    useAppStore.setState({ hijriDaysOffset: 1 });
    await renderAt(TODAY);

    expect(valueOf("hijriConverter.day")).toMatchObject({ now: 15 });
    expect(screen.getByText("Tuesday 24 November 2026")).toBeTruthy();
    expect(
      screen.getByText(
        t("hijriConverter.offsetLine", {
          value: t("settings.hijri.date.adjustments.plusDays", { count: 1 }),
        })
      )
    ).toBeTruthy();

    await userEvent.press(direction("hijriConverter.gregorianToHijri"));
    expect(screen.getByText(`Tuesday ${hijriLine(15, JUMADA_THANI, 1448)}`)).toBeTruthy();
  });

  it("opens the calendar in its place on the Hijri date of the result", async () => {
    const result = await renderAt(TODAY);
    await userEvent.press(direction("hijriConverter.gregorianToHijri"));

    await userEvent.press(screen.getByRole("button", { name: t("hijriConverter.showInCalendar") }));

    const state = result.getRouterState();
    expect(routesNamed(state, BACK_DESTINATION.HIJRI_CALENDAR.route)).toBe(1);
    expect(routesNamed(state, BACK_DESTINATION.HIJRI_CONVERTER.route)).toBe(0);

    expect(screen.getByTestId("pathname").props.children).toBe(
      BACK_DESTINATION.HIJRI_CALENDAR.href
    );
    expect(JSON.parse(screen.getByTestId("params").props.children)).toMatchObject(
      hijriDateParams({ year: 1448, month: JUMADA_THANI, day: 14 })
    );
  });

  it("goes back to Tools when it is alone on the stack", async () => {
    const result = await renderAt(TODAY);

    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.backTo", { screen: t(BACK_DESTINATION.TOOLS.title) }),
      })
    );

    expect(result.getSegments().join("/")).toBe(BACK_DESTINATION.TOOLS.route);
  });

  it("writes the result in Arabic with the in-date month name", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    useAppStore.setState({ locale: AppLocale.AR });
    await renderAt(TODAY);

    await userEvent.press(direction("hijriConverter.gregorianToHijri"));

    expect(screen.getByRole("header", { name: t("tools.hijriConverter.title") })).toBeTruthy();
    expect(screen.getByText(`الثلاثاء ${hijriLine(14, JUMADA_THANI, 1448)}`)).toBeTruthy();
    expect(controlProblems()).toEqual([]);
  });
});

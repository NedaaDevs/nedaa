// First, before expo-router's testing library: that library re-mocks Reanimated
// as it loads, and the screen must bind to the mock below, not to its empty one.
import TodayScreen from "@/app/(tabs)/index";
import { StyleSheet } from "react-native";
import * as Application from "expo-application";
import { PermissionStatus } from "expo-notifications";
import { act, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { getTokenValue } from "tamagui";

import { BOWL_FRAME_PART, RHYTHM_PART } from "@/components/today/CelestialRhythm";
import { PRAYER_GRID_PART, prayerCardId } from "@/components/today/PrayerGrid";
import { TODAY_HEADER_PART } from "@/components/today/TodayHeader";
import { OCCASIONS_PART } from "@/components/hijri/ComingOccasions";
import { BIG_SKY } from "@/constants/BigSky";
import { IMPORTANT_DAYS } from "@/constants/ImportantDays";
import type { UpcomingImportantDay, upcomingImportantDays } from "@/utils/importantDays";
import { ACTIONSHEET_PART } from "@/components/ui/actionsheet";
import { PANE_PART } from "@/components/ui/pane-pair";
import { PANES } from "@/constants/Panes";
import { PLACES_PART } from "@/constants/Places";
import { PRAYER_ID, PRAYER_IDS } from "@/constants/Prayer";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { GRID_PART } from "@/components/ui/grid";
import { FOCUS_COUNTDOWN_PART } from "@/components/today/FocusCountdown";
import { PRAYER_COUNT_PART } from "@/components/today/PrayerCount";
import { SKY_PART } from "@/components/ui/sky-background";
import { AppLocale, AppMode, TextSize } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { controlProblems } from "@/test-helpers/controls";
import { UTC_DAY } from "@/test-helpers/prayerDay";
import { hostNodesIn, styleOf, type HostElement } from "@/test-helpers/text";
import { DUBAI_PLACE, keepPlaces } from "@/test-helpers/savedPlaces";
import { ThemeProvider } from "@/test-helpers/theme";
import { ALARM_TYPE } from "@/constants/Alarm";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import type { ActiveAlarmInfo } from "@/utils/activeAlarmDetector";
import { deviceTimeZone, type HijriDate } from "@/utils/date";
import { TODAY_SCREEN_PART, TODAY_STYLE } from "@/constants/Today";
import { sizeValuesOf } from "@/components/ui/text/sizing";
import { FOCUS_LOOK, FOCUS_SIZE } from "@/constants/Countdown";
import { FoldProvider } from "@/hooks/useFold";
import { division, reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { bigSky } from "@/utils/bigSky";
import config from "../../../tamagui.config";

jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);

// Renders the whole Today screen under a router; a full parallel run passes 5 s.
jest.setTimeout(20_000);
type UpcomingArgs = Parameters<typeof upcomingImportantDays>[0];
// Returns undefined unless a test sets the occasions; the real list is used then.
const mockUpcoming = jest.fn(
  (_args: UpcomingArgs): UpcomingImportantDay[] | undefined => undefined
);
jest.mock("@/utils/importantDays", () => {
  const actual = jest.requireActual("@/utils/importantDays");
  return {
    ...actual,
    upcomingImportantDays: (args: UpcomingArgs) =>
      mockUpcoming(args) ?? actual.upcomingImportantDays(args),
  };
});

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
const mockInsets = { top: 59, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
// The banner reads no alarm's source.
let mockActiveAlarm: Omit<ActiveAlarmInfo, "source"> | null = null;
jest.mock("@/utils/activeAlarmDetector", () => ({
  detectActiveAlarm: () => Promise.resolve(mockActiveAlarm),
  detectSnoozedAlarm: () => Promise.resolve(null),
}));
jest.mock("@/utils/date", () => {
  // A 30-day-month calendar, enough for the occasions to count their days.
  const serial = ({ year, month, day }: HijriDate) => year * 360 + (month - 1) * 30 + day;
  return {
    ...jest.requireActual("@/utils/date"),
    deviceTimeZone: jest.fn(jest.requireActual("@/utils/date").deviceTimeZone),
    HijriNative: {
      fromTimestamp: () => ({ year: 1448, month: 4, day: 12 }),
      addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
      toGregorian: () => ({ year: 2026, month: 9, day: 23 }),
      differenceInDays: (a: HijriDate, b: HijriDate) => serial(b) - serial(a),
    },
  };
});

// null: the permission has not been read yet, so nothing asks for it.
const mockPermission: { status: PermissionStatus | null } = { status: null };
jest.mock("@/hooks/useNotificationPermission", () => ({
  useNotificationPermission: () => mockPermission.status,
}));

const mockOffersUpdateCheck = jest.fn(() => false);
jest.mock("@/utils/updateCheckOffered", () => ({
  offersUpdateCheck: () => mockOffersUpdateCheck(),
}));

const hidden = { includeHiddenElements: true };
/** Any prayer's card. */
const CARD = new RegExp(`^${prayerCardId(PRAYER_IDS[0]).replace(PRAYER_IDS[0], "")}`);
const ALARM_ID = "alarm-1";
const ALARM_TITLE = "Fajr";
const FULL_ROW_WIDTH = "100%";

/** The top padding the views around `element` add above it. */
const topPaddingAbove = (element: HostElement): number => {
  let total = 0;
  for (let node = element.parent; node; node = node.parent) {
    total += Number(styleOf(node)?.paddingTop ?? 0);
  }
  return total;
};

/** The test ids under `element`, in reading order. */
const testIdsIn = (element: HostElement): string[] =>
  hostNodesIn(element).flatMap((node) => (node.props.testID ? [String(node.props.testID)] : []));

/** Whether the countdown comes first in the day, before the prayers. */
const focusLeadsTheDay = () => {
  const ids = testIdsIn(screen.getByTestId(TODAY_SCREEN_PART.SCROLL));
  return ids.indexOf(TODAY_SCREEN_PART.FOCUS) < ids.indexOf(TODAY_SCREEN_PART.DAY);
};

const renderToday = () =>
  renderRouter(
    { [BACK_DESTINATION.HOME.route]: () => <TodayScreen /> },
    {
      initialUrl: BACK_DESTINATION.HOME.href as string,
      wrapper: ({ children }) => (
        <ThemeProvider>
          <FoldProvider>{children}</FoldProvider>
        </ThemeProvider>
      ),
    }
  );

describe("Today", () => {
  beforeEach(async () => {
    mockActiveAlarm = null;
    mockPermission.status = null;
    jest.useFakeTimers({ now: new Date("2026-09-23T14:02:00.000Z") });
    await act(() => i18n.changeLanguage(AppLocale.EN));
    useAppStore.setState({
      mode: AppMode.LIGHT,
      locale: AppLocale.EN,
      hijriDaysOffset: 0,
      upgradePath: UPGRADE_PATH_STATE.PENDING,
    });
    usePreferencesStore.setState({
      showImportantDaysOnHome: false,
      todayStyle: TODAY_STYLE.BOWL,
      textSize: TextSize.DEFAULT,
    });
    useLocationStore.setState({ localizedLocation: { city: "Makkah", country: "Saudi Arabia" } });
    usePrayerTimesStore.setState({
      yesterdayTimings: null,
      todayTimings: UTC_DAY,
      tomorrowTimings: null,
      hasError: false,
      isLoading: false,
      usingDefaultLocation: false,
    });
  });
  afterEach(async () => {
    await setWindow(PHONE);
    resetRegions();
    jest.useRealTimers();
  });

  const turned = ({ width, height }: { width: number; height: number }) => ({
    width: height,
    height: width,
  });
  const DUO_TURNED = turned(WINDOWS.duoInner);
  /** Expanded with two panes, and too short for the large bowl. */
  const SHORT_EXPANDED = { width: 1000, height: 600 };
  /** Bends the window on its middle, or opens it flat. */
  const bend = ({ width, height }: { width: number; height: number }, bent: boolean) =>
    reportRegions(bent ? [division({ x: width / 2 - 15, y: 0, width: 30, height })] : []);
  const otherTimes = () =>
    screen.getByRole("button", { name: new RegExp(`^${i18n.t("otherTimings.title")}`) });
  const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

  it.each([
    [PHONE, PANES.ONE, false],
    [WINDOWS.duoInner, PANES.ONE, false],
    [DUO_TURNED, PANES.ONE, false],
    [DUO_TURNED, PANES.TWO, true],
    [WINDOWS.ipad11, PANES.ONE, false],
    [turned(WINDOWS.ipad11), PANES.ONE, false],
    [WINDOWS.ipad11Half, PANES.ONE, false],
    [WINDOWS.ipad13Half, PANES.ONE, false],
    [WINDOWS.freeForm, PANES.TWO, false],
    [SHORT_EXPANDED, PANES.TWO, false],
  ])("lays out the day at %o in %s, bent: %s", async (window, panes, bent) => {
    await setWindow(window);
    await bend(window, bent);
    await renderToday();
    const ids = testIdsIn(screen.getByTestId(TODAY_SCREEN_PART.SCROLL));

    expect(screen.getAllByTestId(FOCUS_COUNTDOWN_PART.ROOT)).toHaveLength(1);
    expect(screen.getAllByTestId(CARD)).toHaveLength(PRAYER_IDS.length);
    // Read in one order at any width: the header, the countdown, then the prayers.
    expect(ids.indexOf(TODAY_HEADER_PART.PLACE)).toBeLessThan(ids.indexOf(TODAY_SCREEN_PART.FOCUS));
    expect(ids.indexOf(TODAY_SCREEN_PART.FOCUS)).toBeLessThan(ids.indexOf(GRID_PART.ITEM));
    const start = screen.getByTestId(PANE_PART.START);
    const end = screen.getByTestId(PANE_PART.END);
    expect(within(start).getByTestId(TODAY_HEADER_PART.PLACE)).toBeTruthy();
    expect(within(start).getByTestId(FOCUS_COUNTDOWN_PART.ROOT)).toBeTruthy();
    expect(within(end).getAllByTestId(CARD)).toHaveLength(PRAYER_IDS.length);
    // Beside the header the prayers start level with it; under the countdown, at the day's rhythm.
    const { space } = config.tokens;
    const top = screen.getByTestId(TODAY_SCREEN_PART.CONTENT).props.style;
    expect(screen.getByTestId(TODAY_SCREEN_PART.DAY)).toHaveStyle({
      paddingTop: panes === PANES.TWO ? StyleSheet.flatten(top).paddingTop : space["3.5"].val,
    });
    if (panes === PANES.TWO) {
      expect(screen.getByTestId(PANE_PART.PAIR).children).toEqual([start, end]);
      // A pane is a phone page's width: two columns, Isha across the last row.
      expect(within(end).getAllByTestId(GRID_PART.ITEM).at(-1)).toHaveStyle({
        width: FULL_ROW_WIDTH,
      });
    }
  });

  // A fold or a turn keeps the day mounted: the flipped count and each card stay.
  it.each([
    [WINDOWS.duoInner, DUO_TURNED, false],
    [DUO_TURNED, WINDOWS.duoInner, false],
    [WINDOWS.duoOuter, DUO_TURNED, false],
    [DUO_TURNED, DUO_TURNED, true],
  ])("keeps the flipped count and the cards from %o to %o, bent: %s", async (from, to, bent) => {
    await setWindow(from);
    await renderToday();
    const since = i18n.t("today.focus.since", { prayer: i18n.t("prayerTimes.dhuhr") });
    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .press(screen.getByTestId(PRAYER_COUNT_PART.FLIP));
    const count = screen.getByTestId(FOCUS_COUNTDOWN_PART.ROOT);
    const cards = screen.getAllByTestId(CARD);
    expect(screen.getAllByText(since, hidden)).not.toHaveLength(0);

    await setWindow(to);
    await bend(to, bent);

    expect(screen.getAllByText(since, hidden)).not.toHaveLength(0);
    expect(screen.getByTestId(FOCUS_COUNTDOWN_PART.ROOT)).toBe(count);
    screen.getAllByTestId(CARD).forEach((card, index) => expect(card).toBe(cards[index]));
  });

  describe("another place", () => {
    beforeEach(() => {
      jest.mocked(deviceTimeZone).mockReturnValue("UTC");
      keepPlaces(DUBAI_PLACE);
    });
    afterEach(() => act(() => keepPlaces()));

    const showDubai = async () => {
      await renderToday();
      await act(() => useSavedPlacesStore.getState().show(DUBAI_PLACE.id));
    };
    const asrCard = () => screen.getByTestId(prayerCardId(PRAYER_ID.ASR));

    it("shows its times, its clock and when each prayer is for the reader", async () => {
      await showDubai();

      const clock = within(screen.getByTestId(PLACES_PART.CLOCK));
      expect(clock.getByText("18:02", hidden)).toBeTruthy();
      expect(clock.getByText(i18n.t("places.ahead", { duration: "4 hours" }), hidden)).toBeTruthy();
      expect(
        within(asrCard()).getByText(i18n.t("places.yourTime", { time: "15:20" }), hidden)
      ).toBeTruthy();
    });

    it("opens no prayer settings, and goes back to the own place when it is removed", async () => {
      await showDubai();
      expect(asrCard().props.accessibilityHint).toBeUndefined();

      await act(() => useSavedPlacesStore.getState().remove(DUBAI_PLACE.id));
      expect(screen.queryByTestId(PLACES_PART.CLOCK)).toBeNull();
      expect(asrCard().props.accessibilityHint).toBe(i18n.t("a11y.today.prayerCardHint"));
    });

    it("leaves the own page without a clock or a second time", async () => {
      await renderToday();

      expect(screen.getByTestId(PLACES_PART.DOTS)).toBeTruthy();
      expect(screen.queryByTestId(PLACES_PART.CLOCK)).toBeNull();
      expect(screen.queryByText(/your time/, hidden)).toBeNull();
    });
  });

  describe("with room for a large bowl", () => {
    const layoutAt = (window: { width: number; height: number }) => {
      const layout = bigSky({ window, frame: window.width, textScale: 1, folded: false });
      if (!layout) throw new Error("a large bowl expected");
      return layout;
    };

    it.each([[WINDOWS.ipad13], [turned(WINDOWS.ipad13)], [WINDOWS.ipad11], [DUO_TURNED]])(
      "sets the bowl, the count and one row of prayers by the window at %o",
      async (window) => {
        await setWindow(window);
        await renderToday();
        const { column, bowl, focus, cards } = layoutAt(window);

        for (const part of [TODAY_SCREEN_PART.CONTENT, TODAY_SCREEN_PART.DAY]) {
          expect(screen.getByTestId(part)).toHaveStyle({ maxWidth: column });
        }
        expect(screen.getByTestId(BOWL_FRAME_PART.FRAME)).toHaveStyle({
          minHeight: bowl.height,
          maxWidth: bowl.width,
        });
        const name = within(screen.getByTestId(FOCUS_COUNTDOWN_PART.NAME)).getByText(
          i18n.t("prayerTimes.asr")
        );
        expect(name).toHaveStyle({ fontSize: sizeValuesOf(FOCUS_LOOK[focus].name).fontSize });
        for (const id of PRAYER_IDS) {
          expect(screen.getByTestId(prayerCardId(id))).toHaveStyle({
            minHeight: cards.minHeight,
            flexDirection: "column",
          });
        }
        // The bowl and the cards are measured inside the drawn gutters.
        const inner = column - 2 * config.tokens.space.screen.val;
        expect(bowl.width).toBeLessThanOrEqual(inner);
        expect(screen.getAllByTestId(GRID_PART.ITEM)[4]).not.toHaveStyle({ width: FULL_ROW_WIDTH });
        expect(controlProblems()).toEqual([]);
      }
    );

    // [window, the prayer names' size, Other Times' cell, brief header]
    it.each([
      [WINDOWS.ipad13, "xl", "48%", false],
      [turned(WINDOWS.ipad11), "xl", `${100 / 3 - 2}%`, true],
      [WINDOWS.foldEmulator, "md", "48%", true],
    ] as const)(
      "sets the cards' names, Other Times' columns and the header at %o",
      async (window, size, cell, brief) => {
        await setWindow(window);
        await renderToday();

        const name = within(screen.getByTestId(prayerCardId(PRAYER_IDS[0]))).getByText(
          i18n.t("prayerTimes.fajr"),
          hidden
        );
        expect(name).toHaveStyle({ fontSize: sizeValuesOf(size).fontSize });
        const others = screen.getAllByTestId(GRID_PART.ITEM).slice(PRAYER_IDS.length);
        expect(others.length).toBeGreaterThan(1);
        others.forEach((item) => expect(item).toHaveStyle({ width: cell }));
        expect(screen.queryAllByText(i18n.t("brand.name"))).toHaveLength(brief ? 0 : 1);
        expect(screen.getByTestId(TODAY_HEADER_PART.DATE_LINE)).toHaveStyle({
          flexDirection: brief ? "row" : "column",
        });
      }
    );

    it("counts Other Times' columns with the gap it draws", () => {
      const { token, points } = BIG_SKY.other.gap;
      expect(getTokenValue(token, "space")).toBe(points);
    });

    it("keeps the five prayers in a row at a larger text size", async () => {
      usePreferencesStore.setState({ textSize: TextSize.LARGE });
      await setWindow(WINDOWS.ipad13);
      await renderToday();

      expect(screen.getByTestId(prayerCardId(PRAYER_IDS[0]))).toHaveStyle({
        flexDirection: "column",
      });
    });

    it("sets a larger count with no bowl in the simple style", async () => {
      usePreferencesStore.setState({ todayStyle: TODAY_STYLE.SIMPLE });
      await setWindow(WINDOWS.ipad13);
      await renderToday();

      expect(screen.queryByTestId(BOWL_FRAME_PART.FRAME, hidden)).toBeNull();
      const name = within(screen.getByTestId(FOCUS_COUNTDOWN_PART.NAME)).getByText(
        i18n.t("prayerTimes.asr")
      );
      expect(name).toHaveStyle({
        fontSize: sizeValuesOf(FOCUS_LOOK[FOCUS_SIZE.LARGE].name).fontSize,
      });
    });

    it.each([
      [WINDOWS.ipad13, true],
      [turned(WINDOWS.ipad11), true],
      [DUO_TURNED, false],
      [PHONE, false],
    ])("stands Other Times open where it fits, %o: %s", async (window, expanded) => {
      await setWindow(window);
      await renderToday();

      expect(otherTimes().props.accessibilityState).toMatchObject({ expanded });
    });

    // Spread only under an open list: a closed one would move from under the finger.
    it.each([
      [WINDOWS.ipad13, true],
      [WINDOWS.tabletAndroid, true],
      [WINDOWS.foldEmulator, true],
      [DUO_TURNED, false],
      [PHONE, false],
    ])(
      "shares the spare height out where Other Times stands open, %o: %s",
      async (window, spread) => {
        await setWindow(window);
        await renderToday();

        const grown = (testID: string) =>
          StyleSheet.flatten(screen.getByTestId(testID).props.style)?.flexGrow;
        const { contentContainerStyle } = screen.getByTestId(TODAY_SCREEN_PART.SCROLL).props;
        expect(otherTimes().props.accessibilityState.expanded).toBe(spread);
        expect(StyleSheet.flatten(contentContainerStyle).flexGrow).toBe(spread ? 1 : undefined);
        // Above the bowl, under it, and under the prayers: three even parts.
        expect([PANE_PART.START, PANE_PART.END].map(grown)).toEqual(
          spread ? [2, 1] : [undefined, undefined]
        );
        expect(
          [TODAY_SCREEN_PART.CONTENT, TODAY_SCREEN_PART.FOCUS, TODAY_SCREEN_PART.DAY].map(grown)
        ).toEqual(spread ? [1, 1, 1] : [undefined, undefined, undefined]);
      }
    );

    it("opens Other Times with the room, and leaves it as the reader set it", async () => {
      await setWindow(WINDOWS.duoOuter);
      await renderToday();
      const expanded = () => otherTimes().props.accessibilityState.expanded;

      await setWindow(WINDOWS.duoInner);
      expect(expanded()).toBe(true);
      await setWindow(WINDOWS.duoOuter);
      expect(expanded()).toBe(false);

      await setWindow(WINDOWS.duoInner);
      await user().press(otherTimes());
      expect(expanded()).toBe(false);
      await setWindow(DUO_TURNED);
      await setWindow(WINDOWS.duoInner);
      expect(expanded()).toBe(false);
    });
  });

  it("draws the sky behind its content", async () => {
    await renderToday();

    expect(
      screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true })
    ).not.toHaveLength(0);
  });

  // The status bar's fade lines up with the bar only from the window's top.
  it("starts its scroll view at the window top, the day below the status bar", async () => {
    await renderToday();
    const scroll = screen.getByTestId(TODAY_SCREEN_PART.SCROLL);

    expect(topPaddingAbove(scroll)).toBe(0);
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
      paddingTop: mockInsets.top,
    });
  });

  // Beside side tabs no bar sits below, and the home indicator still does.
  it("ends its content above the home indicator where no tab bar covers it", async () => {
    mockInsets.bottom = 20;
    try {
      await renderToday();
      const { contentContainerStyle } = screen.getByTestId(TODAY_SCREEN_PART.SCROLL).props;
      expect(StyleSheet.flatten(contentContainerStyle).paddingBottom).toBe(20);
    } finally {
      mockInsets.bottom = 0;
    }
  });

  it("scrolls an active alarm's banner with the day", async () => {
    mockActiveAlarm = { alarmId: ALARM_ID, alarmType: ALARM_TYPE.FAJR, title: ALARM_TITLE };
    await renderToday();
    const name = i18n.t("a11y.join", {
      first: i18n.t("alarm.banner.ringing"),
      second: ALARM_TITLE,
    });

    const banner = await screen.findByRole("button", { name });
    const scroll = screen.getByTestId(TODAY_SCREEN_PART.SCROLL);
    expect(within(scroll).getByRole("button", { name })).toBe(banner);
  });

  it.each([
    [false, 0],
    [true, 1],
  ])("lists the coming occasions only when asked (on: %s)", async (on, shown) => {
    usePreferencesStore.setState({ showImportantDaysOnHome: on });
    await renderToday();

    expect(
      screen.queryAllByRole("header", { name: i18n.t("importantDays.upcoming") })
    ).toHaveLength(shown);
  });

  // Today's occasion sits under the cards; the list below keeps the ones to come.
  it.each([
    [true, 1],
    [false, 0],
  ])("puts today's occasion under the cards when occasions are on (%s)", async (on, rows) => {
    const [today, later] = IMPORTANT_DAYS;
    mockUpcoming.mockReturnValue([
      { ...today, hijriYear: 1448, daysRemaining: 0, expectedGregorian: new Date() },
      { ...later, hijriYear: 1448, daysRemaining: 5, expectedGregorian: new Date() },
    ]);
    usePreferencesStore.setState({ showImportantDaysOnHome: on });
    try {
      await renderToday();
      const ids = hostNodesIn(screen.getByTestId(TODAY_SCREEN_PART.DAY)).flatMap((node) =>
        node.props.testID ? [String(node.props.testID)] : []
      );

      expect(ids.filter((id) => id === OCCASIONS_PART.TODAY_ROW)).toHaveLength(rows);
      if (on) {
        const row = ids.indexOf(OCCASIONS_PART.TODAY_ROW);
        expect(row).toBeGreaterThan(ids.lastIndexOf(GRID_PART.ITEM));
        expect(row).toBeLessThan(ids.indexOf(OCCASIONS_PART.COUNTDOWN));
      }
    } finally {
      mockUpcoming.mockReset();
    }
  });

  it("names the next prayer above its countdown", async () => {
    await renderToday();

    expect(screen.getByText(i18n.t("today.focus.next"))).toBeTruthy();
    expect(screen.getAllByText(i18n.t("prayerTimes.asr")).length).toBeGreaterThan(0);
  });

  it("opens a prayer's sheet from its card, keeping the card chosen", async () => {
    await renderToday();
    const card = screen.getByRole("button", {
      name: new RegExp(`^${i18n.t("prayerTimes.maghrib")},`),
    });

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.press(card);

    expect(
      screen.getByRole("header", { name: i18n.t("prayerTimes.maghrib"), hidden: true })
    ).toBeTruthy();
    expect(card.props.accessibilityState).toMatchObject({ selected: true });
  });

  // The air does the separating: a wide gutter, more room around what matters.
  it("sets the gutter, the hero's air and the day's tighter rhythm", async () => {
    await renderToday();
    const space = config.tokens.space;

    expect(screen.getByTestId(TODAY_SCREEN_PART.CONTENT)).toHaveStyle({
      paddingLeft: space.screen.val,
      paddingRight: space.screen.val,
      gap: space.heroGap.val,
    });
    expect(screen.getByTestId(TODAY_SCREEN_PART.DAY)).toHaveStyle({ gap: space["3.5"].val });
  });

  // The countdown and the arc are one hero: the countdown sits in the bowl.
  it("sets the countdown inside the bowl, first in the day", async () => {
    await renderToday();
    const bowl = screen.getByTestId(BOWL_FRAME_PART.INSIDE);

    expect(focusLeadsTheDay()).toBe(true);
    expect(within(bowl).getByText(i18n.t("today.focus.next"))).toBeTruthy();
    expect(within(bowl).getByTestId(FOCUS_COUNTDOWN_PART.ROOT)).toHaveStyle({
      alignItems: "center",
    });
  });

  it("draws no progress bar in the bowl style", async () => {
    await renderToday();

    expect(screen.queryAllByTestId(PRAYER_GRID_PART.BAR, hidden)).toHaveLength(0);
  });

  // What the day shows holds in either style the person picked.
  describe.each(Object.values(TODAY_STYLE))("in the %s style", (todayStyle) => {
    beforeEach(() => usePreferencesStore.setState({ todayStyle }));

    it("heads the screen with the Hijri date", async () => {
      await renderToday();

      expect(
        screen.getByRole("header", { name: `12 ${i18n.t("hijriMonths.3")} 1448` })
      ).toBeTruthy();
    });

    it("names the next prayer once in the countdown", async () => {
      await renderToday();
      const focus = screen.getByTestId(TODAY_SCREEN_PART.FOCUS);

      expect(within(focus).getAllByText(i18n.t("prayerTimes.asr"))).toHaveLength(1);
      expect(within(focus).getAllByText(i18n.t("today.focus.untilAthan"), hidden)).not.toHaveLength(
        0
      );
    });

    // Five cards in two columns leave Isha alone, so it takes the whole row.
    it("draws the five prayers, Isha across the last row", async () => {
      await renderToday();
      const cells = screen.getAllByTestId(GRID_PART.ITEM);

      expect(cells).toHaveLength(5);
      expect(cells[4]).toHaveStyle({ width: FULL_ROW_WIDTH });
    });

    it("makes the city row a button named for the city", async () => {
      await renderToday();

      expect(screen.getByRole("button", { name: /Makkah/ })).toBe(
        screen.getByTestId(TODAY_HEADER_PART.PLACE)
      );
    });

    // Sunrise shows once: on the closed Other Times row, never among the prayers.
    it("shows sunrise once, on the closed Other Times row", async () => {
      await renderToday();
      const sunrise = () =>
        screen.getAllByText(i18n.t("otherTimings.sunrise"), { includeHiddenElements: true });

      expect(sunrise()).toHaveLength(1);
      await userEvent
        .setup({ advanceTimers: jest.advanceTimersByTime })
        .press(
          screen.getByRole("button", { name: new RegExp(`^${i18n.t("otherTimings.title")}`) })
        );
      expect(sunrise()).toHaveLength(1);
    });

    // The note above already asks; the open list does not ask a second time.
    it("asks for notifications once, in the note, with the list open", async () => {
      mockPermission.status = PermissionStatus.UNDETERMINED;
      await renderToday();
      await userEvent
        .setup({ advanceTimers: jest.advanceTimersByTime })
        .press(
          screen.getByRole("button", { name: new RegExp(`^${i18n.t("otherTimings.title")}`) })
        );

      expect(
        screen.getAllByRole("button", { name: i18n.t("alerts.permission.allow") })
      ).toHaveLength(1);
      expect(screen.getByText(i18n.t("today.notice.notifications.notAsked"))).toBeTruthy();
      expect(screen.queryByText(i18n.t("otherTimes.permission.notAsked"))).toBeNull();
    });

    it("gives every control a role, a name and a 44pt target", async () => {
      await renderToday();

      expect(controlProblems()).toEqual([]);
    });
  });

  // The simple style: no bowl, the countdown in its row, a bar on the lit card.
  describe("in the simple style", () => {
    beforeEach(() => usePreferencesStore.setState({ todayStyle: TODAY_STYLE.SIMPLE }));

    it("draws no bowl, the countdown first in the day in its row", async () => {
      await renderToday();
      const focus = screen.getByTestId(TODAY_SCREEN_PART.FOCUS);

      expect(screen.queryByTestId(RHYTHM_PART.ROOT, hidden)).toBeNull();
      expect(screen.queryByTestId(BOWL_FRAME_PART.FRAME, hidden)).toBeNull();
      expect(focusLeadsTheDay()).toBe(true);
      expect(within(focus).getByText(i18n.t("today.focus.next"))).toBeTruthy();
      expect(within(focus).getByTestId(FOCUS_COUNTDOWN_PART.ROOT)).not.toHaveStyle({
        alignItems: "center",
      });
    });

    it("keeps the sky's own sun", async () => {
      await renderToday();

      expect(screen.getAllByTestId(SKY_PART.BODIES, hidden)).not.toHaveLength(0);
      expect(screen.getAllByTestId(SKY_PART.SUN, hidden)).toHaveLength(1);
    });

    // 14:02 is between Dhuhr (12:00) and Asr (15:20): Asr's card is lit.
    it("draws one bar, in the lit card", async () => {
      await renderToday();
      const asr = screen.getByRole("button", {
        name: new RegExp(`^${i18n.t("prayerTimes.asr")},`),
      });

      expect(screen.getAllByTestId(PRAYER_GRID_PART.BAR, hidden)).toHaveLength(1);
      expect(within(asr).getByTestId(PRAYER_GRID_PART.BAR, hidden)).toBeTruthy();
    });
  });

  describe("a prayer's details", () => {
    const maghrib = () =>
      screen.getByRole("button", { name: new RegExp(`^${i18n.t("prayerTimes.maghrib")},`) });
    const choose = async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(maghrib());
      return user;
    };

    // An expanded window drawn in two panes: the details take the countdown's place.
    it.each([
      [DUO_TURNED, true],
      [SHORT_EXPANDED, false],
    ])("sit beside the prayers at %o, bent: %s, the card chosen", async (window, bent) => {
      await setWindow(window);
      await bend(window, bent);
      await renderToday();
      await choose();
      const start = screen.getByTestId(PANE_PART.START);

      const title = within(start).getByRole("header", { name: i18n.t("prayerTimes.maghrib") });
      expect(screen.queryByTestId(ACTIONSHEET_PART.BODY, hidden)).toBeNull();
      expect(screen.queryByTestId(FOCUS_COUNTDOWN_PART.ROOT)).toBeNull();
      expect(maghrib().props.accessibilityState).toMatchObject({ selected: true });
      // Read after the header and before the prayers, in the pane they sit in.
      const ids = testIdsIn(screen.getByTestId(TODAY_SCREEN_PART.SCROLL));
      expect(ids.indexOf(TODAY_HEADER_PART.PLACE)).toBeLessThan(
        ids.indexOf(TODAY_SCREEN_PART.DETAIL)
      );
      expect(ids.indexOf(TODAY_SCREEN_PART.DETAIL)).toBeLessThan(ids.indexOf(GRID_PART.ITEM));
      const detail = screen.getByTestId(TODAY_SCREEN_PART.DETAIL);
      expect(within(detail).getAllByRole("header")[0]).toBe(title);
      expect(controlProblems()).toEqual([]);
    });

    it("close beside the prayers and bring the countdown back", async () => {
      await setWindow(SHORT_EXPANDED);
      await renderToday();
      const user = await choose();

      await user.press(
        within(screen.getByTestId(TODAY_SCREEN_PART.DETAIL)).getByRole("button", {
          name: i18n.t("common.close"),
        })
      );

      expect(screen.queryByTestId(TODAY_SCREEN_PART.DETAIL)).toBeNull();
      expect(screen.getByTestId(FOCUS_COUNTDOWN_PART.ROOT)).toBeOnTheScreen();
      expect(maghrib().props.accessibilityState).toMatchObject({ selected: false });
    });

    // The bowl holds the sky's sun while it shows; hidden under the details, it hands it back.
    it("give the page sky its sun back while the bowl is hidden", async () => {
      await setWindow(SHORT_EXPANDED);
      await renderToday();
      expect(screen.queryAllByTestId(SKY_PART.SUN, hidden)).toHaveLength(0);

      const user = await choose();
      expect(screen.getAllByTestId(SKY_PART.SUN, hidden)).toHaveLength(1);

      await user.press(
        within(screen.getByTestId(TODAY_SCREEN_PART.DETAIL)).getByRole("button", {
          name: i18n.t("common.close"),
        })
      );
      // Taken back once the screen is up, the sky fades its sun out.
      await act(() => jest.advanceTimersByTimeAsync(5_000));
      expect(screen.queryAllByTestId(SKY_PART.SUN, hidden)).toHaveLength(0);
    });

    // A phone, even turned wide, and every window drawn in one pane keep the sheet.
    it.each([
      [PHONE],
      [turned(WINDOWS.phoneLarge)],
      [WINDOWS.freeForm],
      [WINDOWS.duoInner],
      [DUO_TURNED],
      [WINDOWS.ipad11],
      [turned(WINDOWS.ipad13)],
    ])("open in the sheet at %o", async (window) => {
      await setWindow(window);
      await renderToday();
      await choose();

      expect(screen.getByTestId(ACTIONSHEET_PART.BODY, hidden)).toBeTruthy();
      expect(screen.queryByTestId(TODAY_SCREEN_PART.DETAIL, hidden)).toBeNull();
      expect(screen.getByTestId(FOCUS_COUNTDOWN_PART.ROOT, hidden)).toBeTruthy();
    });
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    usePreferencesStore.setState({ showImportantDaysOnHome: true });
    await renderToday();

    expect(controlProblems()).toEqual([]);
  });
});

describe("a newer release", () => {
  const RELEASE = {
    version: "999.0.0",
    url: "https://github.com/nedaa-app/nedaa/releases/tag/v999.0.0",
  };
  const notice = () =>
    screen.queryByText(i18n.t("updateCheck.available", { version: RELEASE.version }));

  beforeEach(() => {
    jest.replaceProperty(Application, "nativeApplicationVersion", "3.0.1");
    // Checked just now, so Today sends no request.
    useUpdateCheckStore.setState({ latest: RELEASE, lastCheckedAt: Date.now() });
  });
  afterEach(() => {
    mockOffersUpdateCheck.mockReturnValue(false);
    useUpdateCheckStore.setState(useUpdateCheckStore.getInitialState(), true);
  });

  it("shows on Today in an install that looks for updates", async () => {
    mockOffersUpdateCheck.mockReturnValue(true);
    await renderToday();
    expect(notice()).toBeTruthy();
  });

  it("stays off Today in every other install", async () => {
    await renderToday();
    expect(notice()).toBeNull();
  });
});

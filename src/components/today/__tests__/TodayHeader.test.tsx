import { Text } from "react-native";
import { usePathname } from "expo-router";
import { fireEvent, userEvent, within } from "@testing-library/react-native";
import { act, renderRouter, screen } from "expo-router/testing-library";

import config from "../../../../tamagui.config";
import { TODAY_HEADER_PART, TodayHeader } from "@/components/today/TodayHeader";
import { ROLE_RATIO } from "@/components/ui/text/sizing";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AppLocale, AppMode, TextSize } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { EMPTY_MEMORY, useCityCheckStore } from "@/stores/cityCheck";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { DUBAI_CITY } from "@/test-helpers/place";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";
import { controlProblems } from "@/test-helpers/controls";
import { fontSizeOf, hostNodesIn, lineRatioOf } from "@/test-helpers/text";
import { PHONE, setWindow } from "@/test-helpers/window";

// hijri-native is a native module; the header reads today's Hijri date from it.
const mockFromTimestamp = jest.fn((_seconds: number, _timezone: string) => ({
  year: 1448,
  month: 4,
  day: 12,
}));
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: {
    fromTimestamp: (seconds: number, timezone: string) => mockFromTimestamp(seconds, timezone),
    addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
  },
}));

const LIGHT = config.themes.light;
const CITY = "Makkah";
const COUNTRY = "Saudi Arabia";
const PLACE = i18n.t("place.name", { city: CITY, country: COUNTRY });

const mockTrustedCityNear = jest.fn();

jest.mock("@/utils/cityCheck/cityNear", () => ({
  trustedCityNear: (...args: unknown[]) => mockTrustedCityNear(...args),
}));

const DUBAI_ROW = {
  gid: DUBAI_CITY.cityId ?? 0,
  name: DUBAI_CITY.name,
  names: DUBAI_CITY.names,
  latitude: DUBAI_CITY.latitude,
  longitude: DUBAI_CITY.longitude,
  countryCode: DUBAI_CITY.countryCode,
  country: DUBAI_CITY.country,
  region: null,
  population: 1_000_000,
  timezone: DUBAI_CITY.timezone,
};

type Json = ReturnType<typeof screen.toJSON>;

/** Every string in the rendered tree, in reading order. */
const textsInOrder = (node: Json | Json[]): string[] => {
  if (node === null) return [];
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(textsInOrder);
  return (node.children ?? []).flatMap((child) => textsInOrder(child as Json));
};

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const renderHeader = () =>
  renderRouter(
    {
      [BACK_DESTINATION.HOME.route]: () => (
        <>
          <TodayHeader />
          <Pathname />
        </>
      ),
      [BACK_DESTINATION.SETTINGS_LOCATION.route]: () => <Pathname />,
      [BACK_DESTINATION.PLACES.route]: () => <Pathname />,
    },
    {
      initialUrl: BACK_DESTINATION.HOME.href as string,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

describe("TodayHeader", () => {
  beforeEach(async () => {
    jest.useFakeTimers({ now: new Date("2026-09-23T09:00:00.000Z") });
    await act(() => i18n.changeLanguage(AppLocale.EN));
    useAppStore.setState({ mode: AppMode.LIGHT, locale: AppLocale.EN, hijriDaysOffset: 0 });
    usePreferencesStore.setState({ useWesternNumerals: false, textSize: TextSize.DEFAULT });
    mockTrustedCityNear.mockResolvedValue(null);
    useCityCheckStore.setState({ cityCheck: EMPTY_MEMORY });
    useLocationStore.setState({
      localizedLocation: { city: CITY, country: COUNTRY },
      locationDetails: {
        ...useLocationStore.getState().locationDetails,
        timezone: "UTC",
      },
    });
  });
  afterEach(() => jest.useRealTimers());

  it("heads the day with its Hijri date", async () => {
    await renderHeader();

    expect(
      screen.getByRole("header", { name: `12 ${i18n.t("hijriMonths.3")} 1448` })
    ).toBeOnTheScreen();
  });

  // The user's Hijri correction moves the date the whole app shows.
  it("applies the user's Hijri correction", async () => {
    useAppStore.setState({ hijriDaysOffset: 1 });
    await renderHeader();

    expect(screen.getByRole("header", { name: `13 ${i18n.t("hijriMonths.3")} 1448` })).toBeTruthy();
  });

  it("gives the Gregorian date with its day name, muted for the sky", async () => {
    await renderHeader();

    const line = screen.getByText(
      i18n.t("today.gregorianDate", { day: "Wednesday", date: "23 September 2026" })
    );

    expect(line).toHaveStyle({ color: LIGHT.mutedSky.val });
  });

  // 22:00 UTC is already Thursday in Makkah; the header reads the city's day.
  it("dates the day in the location's timezone, asking Hijri in seconds", async () => {
    const now = new Date("2026-09-23T22:00:00.000Z");
    jest.setSystemTime(now);
    useLocationStore.setState({
      locationDetails: { ...useLocationStore.getState().locationDetails, timezone: "Asia/Riyadh" },
    });
    await renderHeader();

    expect(
      screen.getByText(
        i18n.t("today.gregorianDate", { day: "Thursday", date: "24 September 2026" })
      )
    ).toBeTruthy();
    expect(mockFromTimestamp).toHaveBeenCalledWith(Math.floor(now.getTime() / 1000), "Asia/Riyadh");
  });

  // The date can be Arabic, so its title size needs the Arabic line floor.
  // The date leads the header quietly; the bowl's countdown is the hero.
  it("sets the Hijri date at its title size, on a line box Arabic fits", async () => {
    await renderHeader();
    const date = screen.getByRole("header");

    expect(date).toHaveStyle({ fontSize: fontSizeOf("label"), color: LIGHT.fg.val });
    expect(lineRatioOf(date)).toBeGreaterThanOrEqual(ROLE_RATIO.title);
  });

  it("sets the Gregorian date and the place at reading size", async () => {
    await renderHeader();

    expect(
      screen.getByText(
        i18n.t("today.gregorianDate", { day: "Wednesday", date: "23 September 2026" })
      )
    ).toHaveStyle({ fontSize: fontSizeOf("md") });
    expect(screen.getByText(PLACE)).toHaveStyle({ fontSize: fontSizeOf("md") });
  });

  // Level 3: the brand, the Gregorian line and the place wait for the eye.
  it("keeps the brand and the place at the quiet level", async () => {
    await renderHeader();

    expect(screen.getByText(i18n.t("brand.name"))).toHaveStyle({
      fontSize: fontSizeOf("md"),
      color: LIGHT.mutedSky.val,
    });
    expect(screen.getByText(PLACE)).toHaveStyle({ color: LIGHT.mutedSky.val });
  });

  describe("on a short window", () => {
    const SE = { width: 375, height: 667 };
    afterEach(() => setWindow(PHONE));

    // The brand gives way so the cards start higher on a small phone.
    it("drops the brand and sets both dates on one line", async () => {
      await setWindow(SE);
      await renderHeader();
      const line = screen.getByTestId(TODAY_HEADER_PART.DATE_LINE);

      expect(screen.queryByText(i18n.t("brand.name"))).toBeNull();
      expect(line).toHaveStyle({ flexDirection: "row", flexWrap: "wrap" });
      expect(within(line).getByRole("header")).toBeOnTheScreen();
      expect(
        within(line).getByText(
          i18n.t("today.gregorianDate", { day: "Wednesday", date: "23 September 2026" })
        )
      ).toBeOnTheScreen();
    });

    // Real windows on both sides of Tamagui's `short` query (≤820 pt high).
    const BRAND_BY_WINDOW = [
      { window: "iPhone SE", height: 667, short: true },
      { window: "iPhone 13 mini", height: 812, short: true },
      { window: "the short query's edge", height: 820, short: true },
      { window: "one point over the edge", height: 821, short: false },
      { window: "iPhone 16e", height: 844, short: false },
      { window: "iPhone 16 Plus", height: 932, short: false },
      // Android's adjustResize takes the keyboard off the window's height.
      { window: "a 932 pt phone with the keyboard open", height: 600, short: true },
    ];

    it.each(BRAND_BY_WINDOW)(
      "on $window ($height pt) the header is short: $short",
      async ({ height, short }) => {
        await setWindow({ width: 390, height });
        await renderHeader();

        expect(screen.queryByText(i18n.t("brand.name")) === null).toBe(short);
        expect(screen.getByTestId(TODAY_HEADER_PART.DATE_LINE)).toHaveStyle({
          flexDirection: short ? "row" : "column",
        });
      }
    );

    /** Lays the header out at `line` wide, with each date at its own width. */
    const layOutAt = (line: number, hijri: number, gregorian: number) =>
      act(() => {
        const at = (testID: string, width: number) =>
          fireEvent(screen.getByTestId(testID), "layout", {
            nativeEvent: { layout: { x: 0, y: 0, width, height: 24 } },
          });
        at(TODAY_HEADER_PART.HEADER, line);
        at(TODAY_HEADER_PART.HIJRI, hijri);
        at(TODAY_HEADER_PART.GREGORIAN, gregorian);
      });

    const separator = () =>
      screen.queryByTestId(TODAY_HEADER_PART.SEPARATOR, { includeHiddenElements: true });

    // Arabic, or a larger text size, can make the two dates overrun one line.
    it("drops the dot and gives the Gregorian date its own line when the dates wrap", async () => {
      await setWindow(SE);
      await renderHeader();

      await layOutAt(343, 190, 170);

      expect(separator()).toBeNull();
      expect(screen.getByTestId(TODAY_HEADER_PART.GREGORIAN_LINE)).toHaveStyle({
        flexBasis: "100%",
      });
    });

    it("joins the dates with the dot again once they fit one line", async () => {
      await setWindow(SE);
      await renderHeader();
      await layOutAt(343, 190, 170);

      await layOutAt(343, 120, 170);

      expect(separator()).toBeOnTheScreen();
      expect(screen.getByTestId(TODAY_HEADER_PART.GREGORIAN_LINE)).not.toHaveStyle({
        flexBasis: "100%",
      });
    });

    // Before the first layout nothing says the dates fit, so no dot can sit alone.
    it("draws no dot and stacks the dates until the header is measured", async () => {
      await setWindow(SE);
      await renderHeader();

      expect(separator()).toBeNull();
      expect(screen.getByTestId(TODAY_HEADER_PART.GREGORIAN_LINE)).toHaveStyle({
        flexBasis: "100%",
      });
    });

    // The joining dot is drawn, not read: the header and the date are spoken.
    it("hides the joining dot from screen readers", async () => {
      await setWindow(SE);
      await renderHeader();
      await layOutAt(343, 120, 170);

      expect(screen.queryByText("·")).toBeNull();
      expect(screen.getByText("·", { includeHiddenElements: true })).toBeTruthy();
    });
  });

  // One quiet line under the Gregorian date: city and country together.
  it("names the city and country in one line under the dates", async () => {
    await renderHeader();
    const dates = screen.getByTestId(TODAY_HEADER_PART.DATES);
    const line = screen.getByTestId(TODAY_HEADER_PART.PLACE);

    expect(within(line).getByText(PLACE)).toBeOnTheScreen();
    expect(within(dates).getByTestId(TODAY_HEADER_PART.PLACE)).toBe(line);
    expect(line).toHaveStyle({ flexDirection: "row", minHeight: 44 });
  });

  it("points the place row onward with a chevron at its end", async () => {
    await renderHeader();

    const row = screen.getByTestId(TODAY_HEADER_PART.PLACE);

    expect(row.children.at(-1)).toBe(within(row).getByTestId(TODAY_HEADER_PART.CHEVRON_RIGHT));
  });

  // Jest lays nothing out, so this pins the rule: the line wraps, never cut.
  it.each(Object.values(TextSize))(
    "at text size %s wraps the place rather than truncate it",
    async (textSize) => {
      usePreferencesStore.setState({ textSize });
      await renderHeader();
      const place = screen.getByText(PLACE);

      expect(place.props.numberOfLines).toBeUndefined();
      expect(place).toHaveStyle({ flexShrink: 1 });
      expect(screen.getByTestId(TODAY_HEADER_PART.DATES)).toHaveStyle({ flexShrink: 0 });
    }
  );

  // The store starts the localized name empty, not missing.
  it("names the place from the device address until the localized name lands", async () => {
    useLocationStore.setState({
      localizedLocation: { city: "", country: "" },
      locationDetails: {
        ...useLocationStore.getState().locationDetails,
        address: { city: CITY, country: COUNTRY },
      },
    });
    await renderHeader();

    expect(within(screen.getByTestId(TODAY_HEADER_PART.PLACE)).getByText(PLACE)).toBeTruthy();
  });

  it("names the city alone when the country is not known", async () => {
    useLocationStore.setState({ localizedLocation: { city: CITY, country: "" } });
    await renderHeader();

    expect(within(screen.getByTestId(TODAY_HEADER_PART.PLACE)).getByText(CITY)).toBeTruthy();
  });

  // A device fix can save coordinates before any name is known for them.
  it("keeps a way to Location when the place has no name yet", async () => {
    useLocationStore.setState({
      localizedLocation: { city: "", country: "" },
      locationDetails: { ...useLocationStore.getState().locationDetails, address: null },
    });
    await renderHeader();
    const place = screen.getByTestId(TODAY_HEADER_PART.PLACE);

    expect(within(place).getByText(i18n.t("settings.location.title"))).toBeTruthy();
    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .press(screen.getByRole("button", { name: i18n.t("settings.location.title") }));

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.SETTINGS_LOCATION.href)
    );
  });

  const pressPlace = () =>
    userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .press(screen.getByTestId(TODAY_HEADER_PART.PLACE));

  // Only the place row opens a screen; the dates are read, not pressed.
  it("opens Places from the place row", async () => {
    await renderHeader();

    expect(screen.getByTestId(TODAY_HEADER_PART.PLACE)).toHaveAccessibleName(
      i18n.t("a11y.location.currentCity", { city: PLACE })
    );
    await pressPlace();

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.PLACES.href)
    );
  });

  it("opens the location settings while the place has no name", async () => {
    useLocationStore.setState({ localizedLocation: { city: "", country: "" } });
    await renderHeader();

    expect(screen.getByTestId(TODAY_HEADER_PART.PLACE).props.accessibilityHint).toBe(
      i18n.t("a11y.today.locationHint")
    );
    await pressPlace();

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.SETTINGS_LOCATION.href)
    );
  });

  it("gives the place row the hint and leaves the dates without a tap", async () => {
    await renderHeader();
    const place = screen.getByTestId(TODAY_HEADER_PART.PLACE);

    const pressable = hostNodesIn(screen.getByTestId(TODAY_HEADER_PART.DATES)).filter(
      (node) => node.props.onResponderRelease !== undefined
    );

    expect(place.props.accessibilityHint).toBe(i18n.t("a11y.places.listHint"));
    expect(pressable).toEqual([place]);
  });

  // The note follows the city line in the date block, so it is read next.
  it("sets the zone note under the city line, after it in reading order", async () => {
    const at = Date.now();
    useCityCheckStore.getState().keep({ lat: DUBAI_ROW.latitude, lng: DUBAI_ROW.longitude, at });
    mockTrustedCityNear.mockResolvedValue(DUBAI_ROW);
    useLocationStore.setState({
      locationDetails: { ...useLocationStore.getState().locationDetails, timezone: "Asia/Riyadh" },
    });
    await renderHeader();
    const text = i18n.t("location.zone.note.behind.hours", {
      count: 1,
      saved: CITY,
      place: "Dubai",
    });
    await screen.findByText(text);
    const order = textsInOrder(screen.toJSON());

    expect(within(screen.getByTestId(TODAY_HEADER_PART.DATES)).getByText(text)).toBeTruthy();
    expect(order.indexOf(text)).toBeGreaterThan(order.indexOf(PLACE));
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderHeader();

    expect(controlProblems()).toEqual([]);
  });
});

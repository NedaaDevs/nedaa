import HijriConverter from "@/app/hijri-converter";
import { Text } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HIJRI_CALENDAR_PARAM, HIJRI_CALENDAR_SECTION } from "@/constants/HijriCalendar";
import { HIJRI_DATE_PARAM } from "@/constants/HijriConverter";
import { hijriDateUrl, routesNamed } from "@/test-helpers/hijriDateRoute";

// hijri-native is a native module; the model gives every month a fixed length.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));

const RouteProbe = () => <Text testID="params">{JSON.stringify(useLocalSearchParams())}</Text>;

const renderAt = (url: string) =>
  renderRouter(
    {
      [BACK_DESTINATION.HIJRI_CONVERTER.route]: () => <HijriConverter />,
      [BACK_DESTINATION.HIJRI_CALENDAR.route]: RouteProbe,
    },
    { initialUrl: url }
  );

const params = () => JSON.parse(screen.getByTestId("params").props.children);

describe("Hijri converter route", () => {
  it("opens the calendar on its date panel in its place", async () => {
    const result = await renderAt(BACK_DESTINATION.HIJRI_CONVERTER.href);

    expect(result.getPathname()).toBe(BACK_DESTINATION.HIJRI_CALENDAR.href);
    expect(routesNamed(result.getRouterState(), BACK_DESTINATION.HIJRI_CONVERTER.route)).toBe(0);
    expect(params()).toEqual({
      [HIJRI_CALENDAR_PARAM.SECTION]: HIJRI_CALENDAR_SECTION.CONVERTER,
    });
  });

  it("opens the calendar on the Hijri date it carries", async () => {
    const date = { year: 1448, month: 7, day: 13 };
    const result = await renderAt(hijriDateUrl(BACK_DESTINATION.HIJRI_CONVERTER.href, date));

    expect(result.getPathname()).toBe(BACK_DESTINATION.HIJRI_CALENDAR.href);
    expect(params()).toEqual({
      [HIJRI_DATE_PARAM.YEAR]: "1448",
      [HIJRI_DATE_PARAM.MONTH]: "7",
      [HIJRI_DATE_PARAM.DAY]: "13",
    });
  });

  it("drops a malformed date and opens the date panel", async () => {
    await renderAt(
      hijriDateUrl(BACK_DESTINATION.HIJRI_CONVERTER.href, { year: "14x8", month: 7, day: 1 })
    );

    expect(params()).toEqual({
      [HIJRI_CALENDAR_PARAM.SECTION]: HIJRI_CALENDAR_SECTION.CONVERTER,
    });
  });
});

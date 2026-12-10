import { renderHook } from "@testing-library/react-native";

import { AppLocale } from "@/enums/app";
import { useQadaDayText } from "@/hooks/useQadaDayText";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";

// Android's calendar throws on a zone it does not know; each other day of the
// phone's zone maps to that day of Safar 1448.
jest.mock("@/utils/date", () => {
  const PHONE_ZONE = "Asia/Riyadh";
  return {
    ...jest.requireActual("@/utils/date"),
    deviceTimeZone: () => PHONE_ZONE,
    HijriNative: {
      fromTimestamp: (seconds: number, timezone: string) => {
        if (timezone !== PHONE_ZONE) throw new Error("Unknown time-zone ID");
        return { year: 1448, month: 2, day: new Date(seconds * 1000).getUTCDate() };
      },
      addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
    },
  };
});

const t = i18n.t.bind(i18n);

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-11T09:00:00.000Z") });
  useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
  usePreferencesStore.setState({ useWesternNumerals: true });
});

afterEach(() => jest.useRealTimers());

describe("a Qada row's day", () => {
  it("is read on the phone's zone when the calendar cannot read the place's", async () => {
    useLocationStore.setState({
      locationDetails: {
        ...useLocationStore.getState().locationDetails,
        timezone: "Nowhere/Unknown",
      },
    });
    const { result } = await renderHook(() => useQadaDayText());

    expect(result.current("2026-12-03T10:00:00.000Z")).toEqual({
      today: false,
      text: `3 ${t("hijriMonths.1")}`,
    });
    expect(result.current("2026-12-11T08:00:00.000Z")).toEqual({
      today: true,
      text: t("hijriCalendar.today"),
    });
  });
});

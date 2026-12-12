import { renderHook } from "@testing-library/react-native";

import { RAMADAN_MONTH } from "@/constants/Hijri";
import { AppLocale } from "@/enums/app";
import { useQadaDayText } from "@/hooks/useQadaDayText";
import { useTodayDates } from "@/hooks/useTodayDates";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { gregorianOf } from "@/test-helpers/hijriCalendarModel";
import { deviceTimeZone } from "@/utils/date";
import { isRamadanAt } from "@/utils/hijriDay";
import { nextHijriOccurrence } from "@/utils/importantDays";
import { hijriDayAt } from "@/utils/moonPhase";

// The phone's calendar reads only the phone's own zone, as Android's calendar
// throws on a place zone its time-zone data lacks.
jest.mock("@/utils/date", () => {
  const model = jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel;
  const PHONE_ZONE = "Asia/Riyadh";
  const fromTimestamp = (seconds: number, timezone: string) => {
    if (timezone !== PHONE_ZONE) throw new Error("Unknown time-zone ID");
    return model.fromTimestamp(seconds, timezone);
  };
  return {
    ...jest.requireActual("@/utils/date"),
    deviceTimeZone: () => PHONE_ZONE,
    HijriNative: {
      ...model,
      fromTimestamp,
      today: (timezone: string) => fromTimestamp(Date.now() / 1000, timezone),
    },
  };
});

// A zone newer than the phone's time-zone data.
const PLACE_ZONE = "America/Ciudad_Juarez";
const OFFSET = 1;
// The day before Ramadan, which the +1 correction makes its first day.
const NOW = gregorianOf(1448, RAMADAN_MONTH - 1, 29);

/** Each caller's answer for a zone, with the place's zone set in the store. */
const answersFor = async (timezone: string) => {
  useLocationStore.setState({
    locationDetails: { ...useLocationStore.getState().locationDetails, timezone },
  });
  const { result: dates } = await renderHook(() => useTodayDates());
  const { result: dayText } = await renderHook(() => useQadaDayText());
  return {
    ramadan: isRamadanAt(NOW, timezone, OFFSET),
    moonDay: hijriDayAt(NOW, timezone, OFFSET),
    occasion: nextHijriOccurrence({
      hijriMonth: 10,
      hijriDay: 1,
      timezone,
      hijriDaysOffset: OFFSET,
      now: NOW,
    }),
    occasionByClock: nextHijriOccurrence({
      hijriMonth: 10,
      hijriDay: 1,
      timezone,
      hijriDaysOffset: OFFSET,
    }),
    todayHijri: dates.current.hijri,
    qadaDay: dayText.current(NOW.toISOString()),
  };
};

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: OFFSET });
  usePreferencesStore.setState({ useWesternNumerals: true });
});

afterEach(() => jest.useRealTimers());

describe("a place zone the calendar cannot read", () => {
  it("gives every caller the phone zone's Hijri day", async () => {
    const onPhone = await answersFor(deviceTimeZone());

    expect(await answersFor(PLACE_ZONE)).toEqual(onPhone);
    expect(onPhone.ramadan).toBe(true);
  });
});

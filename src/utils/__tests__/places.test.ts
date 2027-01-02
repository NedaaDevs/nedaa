import { daysAround, missingMonths, placeDates, savedPlaceOf } from "@/utils/places";
import { RIYADH_CITY } from "@/test-helpers/place";
import { RIYADH_DAY, RIYADH_ZONE } from "@/test-helpers/prayerDay";

const on = (date: number) => ({ ...RIYADH_DAY, date });

describe("savedPlaceOf", () => {
  it("names a city by its list id", () => {
    expect(savedPlaceOf(RIYADH_CITY).id).toBe(String(RIYADH_CITY.cityId));
  });

  it("gives one typed point one id, whatever its last digits", () => {
    const typed = { ...RIYADH_CITY, cityId: null };
    const nearby = { ...typed, latitude: typed.latitude + 0.0001 };
    expect(savedPlaceOf(nearby).id).toBe(savedPlaceOf(typed).id);
  });
});

describe("placeDates", () => {
  it("starts on yesterday by the place's own calendar", () => {
    const now = new Date("2027-01-02T22:30:00Z");
    expect(placeDates(now, RIYADH_ZONE).slice(0, 3)).toEqual([20270102, 20270103, 20270104]);
    expect(placeDates(now, "America/New_York").slice(0, 3)).toEqual([20270101, 20270102, 20270103]);
  });
});

describe("daysAround", () => {
  it("moves to the next day at the place's midnight", () => {
    const days = [on(20270101), on(20270102), on(20270103)];
    const before = daysAround(days, new Date("2027-01-02T20:59:00Z"), RIYADH_ZONE);
    const after = daysAround(days, new Date("2027-01-02T21:00:00Z"), RIYADH_ZONE);
    expect(before.today?.date).toBe(20270102);
    expect(after).toEqual({ yesterday: on(20270102), today: on(20270103), tomorrow: null });
  });
});

describe("missingMonths", () => {
  it("asks for nothing when every date is stored", () => {
    expect(missingMonths([20270101, 20270102], [on(20270101), on(20270102)])).toEqual([]);
  });

  it("asks once a year, from the first missing month", () => {
    const dates = [20261230, 20261231, 20270101, 20270102];
    expect(missingMonths(dates, [on(20261230)])).toEqual([
      { year: 2026, month: 12 },
      { year: 2027, month: 1 },
    ]);
  });
});

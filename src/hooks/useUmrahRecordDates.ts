import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import type { UmrahRecord } from "@/types/umrah";

/** The Hijri and Gregorian day a finished Umrah began on, in Makkah. */
export type UmrahRecordDates = {
  /** Null for a record whose Hijri day was not kept. */
  hijri: { shown: string; spoken: string } | null;
  gregorian: string;
};

/** A finished Umrah's day, the same on every surface that shows it. */
export const useUmrahRecordDates = () => {
  const text = useHijriCalendarText();
  return (record: Pick<UmrahRecord, "hijriDate" | "gregorianDate">): UmrahRecordDates => {
    const [day, month, year] = record.hijriDate.split(" ").map(Number);
    const kept = [day, month, year].every((part) => Number.isInteger(part) && part > 0);
    // The record keeps its Makkah day; noon keeps that day in any zone.
    const gregorian = text.gregorianDate(new Date(`${record.gregorianDate}T12:00:00`));
    if (!kept) return { hijri: null, gregorian };
    return {
      hijri: {
        shown: text.hijriDate({ day, month }, text.yearAh(year)),
        spoken: text.hijriDate({ day, month }, text.spokenYearAh(year)),
      },
      gregorian,
    };
  };
};

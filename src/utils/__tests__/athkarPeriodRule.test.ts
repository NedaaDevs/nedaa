import { addDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

import fixture from "@/utils/__tests__/fixtures/athkar-widget-periods.json";
import { athkarPeriodAt, athkarSpans } from "@/utils/athkarPeriodRule";
import type { AthkarSpan } from "@/utils/athkarPeriodRule";
import type { DayPrayerTimes } from "@/types/prayerTimes";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// The span holding now, else the clock's half day in the city's zone,
// ending at noon, midnight or the next span's start, whichever is first.
const lookup = (now: Date, spans: AthkarSpan[], timezone: string) => {
  const t = now.getTime();
  const span = spans.find(({ from, until }) => from <= t && t < until);
  if (span) return { period: span.period, day: span.day, until: span.until };
  const { period, day } = athkarPeriodAt(now, [], timezone);
  const date = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  const halfEnds =
    t < fromZonedTime(`${date}T12:00:00`, timezone).getTime()
      ? fromZonedTime(`${date}T12:00:00`, timezone)
      : fromZonedTime(
          `${formatInTimeZone(addDays(now, 1), timezone, "yyyy-MM-dd")}T00:00:00`,
          timezone
        );
  const nextSpan = spans.find(({ from }) => from > t)?.from ?? Infinity;
  return { period, day, until: Math.min(halfEnds.getTime(), nextSpan) };
};

describe.each(fixture.scenarios)("$name", ({ timezone, days, spans, cases }) => {
  const stored = days as unknown as DayPrayerTimes[];
  const stretches = spans as AthkarSpan[];

  it("builds the spans the fixture holds", () => {
    expect(athkarSpans(stored, timezone)).toEqual(spans);
  });

  it.each(cases)("$name", (testCase) => {
    const at = new Date(testCase.now);
    const { period, day } = testCase;
    expect(athkarPeriodAt(at, stored, timezone)).toMatchObject({ period, day });
    const found = lookup(at, stretches, timezone);
    expect({ period: found.period, day: found.day }).toEqual({ period, day });
    // Every case says when its answer ends; the widgets redraw then.
    expect(typeof testCase.until).toBe("string");
    expect(new Date(found.until)).toEqual(new Date(testCase.until));
  });

  it("agrees with the rule at every step around its cases", () => {
    const times = cases.map(({ now }) => Date.parse(now));
    const end = Math.max(...times) + 2 * DAY_MS;
    for (let t = Math.min(...times) - 2 * DAY_MS; t < end; t += 7 * 60 * 1000) {
      const now = new Date(t);
      const { period, day } = athkarPeriodAt(now, stored, timezone);
      const found = lookup(now, stretches, timezone);
      expect({ period: found.period, day: found.day }).toEqual({ period, day });
      expect(found.until).toBeGreaterThan(t);
    }
  });
});

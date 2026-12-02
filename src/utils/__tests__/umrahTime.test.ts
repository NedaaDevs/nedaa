import { UMRAH_STAGE } from "@/enums/umrah";
import type { RiteVisit } from "@/types/umrah";
import { clockMinutesBetween, umrahMinutes, umrahSpan } from "@/utils/umrahTime";

/** An instant in Makkah time (UTC+3), the page's scenario. */
const makkah = (day: number, time: string) => `2026-11-${day}T${time}:00+03:00`;

const visit = (rite: RiteVisit["rite"], enteredAt: string, leftAt: string): RiteVisit => ({
  rite,
  enteredAt: new Date(enteredAt).toISOString(),
  leftAt: new Date(leftAt).toISOString(),
});

// Tawaf 9:10-10:05 PM, Sa'i 10:40-11:52 PM, Tahallul 12:20-12:45 AM.
const SCENARIO: RiteVisit[] = [
  visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "22:05")),
  visit(UMRAH_STAGE.SAI, makkah(23, "22:40"), makkah(23, "23:52")),
  visit(UMRAH_STAGE.TAHALLUL, makkah(24, "00:20"), makkah(24, "00:45")),
];

describe("clockMinutesBetween", () => {
  it("matches the minutes to the clock times shown, seconds dropped", () => {
    // Shown as 9:10 to 10:05 PM, so 55 minutes, not the 54 the seconds give.
    const minutes = clockMinutesBetween(
      new Date("2026-11-23T18:10:40Z"),
      new Date("2026-11-23T19:05:20Z")
    );
    expect(minutes).toBe(55);
  });

  it("is never negative", () => {
    expect(clockMinutesBetween(new Date(makkah(23, "22:00")), new Date(makkah(23, "21:00")))).toBe(
      0
    );
  });
});

describe("umrahSpan", () => {
  it("runs from the first Tawaf entry to the last Tahallul exit", () => {
    expect(umrahSpan(SCENARIO)).toEqual({
      start: new Date(makkah(23, "21:10")),
      end: new Date(makkah(24, "00:45")),
      minutes: 215,
    });
  });

  it("counts a pause inside a rite toward the Umrah", () => {
    const paused = [
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "21:30")),
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:50"), makkah(23, "22:05")),
      ...SCENARIO.slice(1),
    ];
    expect(umrahSpan(paused)?.minutes).toBe(215);
  });

  it("is null with nothing timed", () => {
    expect(umrahSpan([])).toBeNull();
  });
});

describe("umrahMinutes", () => {
  it("runs first entry to last exit for an Umrah taken in one go", () => {
    expect(umrahMinutes(SCENARIO, false)).toBe(215);
  });

  it("adds up only the visits for an Umrah resumed after an absence", () => {
    // 55 + 72 + 25 minutes; the gaps between visits are left out.
    expect(umrahMinutes(SCENARIO, true)).toBe(152);
  });
});

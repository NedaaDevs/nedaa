import { UMRAH_STAGE } from "@/enums/umrah";
import { isOrderedVisits } from "@/test-helpers/umrahVisits";
import type { RiteVisit } from "@/types/umrah";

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

describe("isOrderedVisits", () => {
  it("accepts the scenario", () => {
    expect(isOrderedVisits(SCENARIO)).toBe(true);
  });

  it("refuses a visit that ends before it starts", () => {
    const backwards = [visit(UMRAH_STAGE.TAWAF, makkah(23, "22:05"), makkah(23, "21:10"))];
    expect(isOrderedVisits(backwards)).toBe(false);
  });

  it("refuses a rite that crosses into its neighbour", () => {
    const crossing = [
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "22:45")),
      ...SCENARIO.slice(1),
    ];
    expect(isOrderedVisits(crossing)).toBe(false);
  });

  it("allows one rite to end the minute the next begins", () => {
    const touching = [
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "22:40")),
      ...SCENARIO.slice(1),
    ];
    expect(isOrderedVisits(touching)).toBe(true);
  });
});

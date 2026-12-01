import config from "../../../tamagui.config";
import {
  DAY_CELL_MIN_WIDTH,
  DAYS_PER_WEEK,
  EXPANDED_COLUMN_FLEX,
  EXPANDED_MONTH_WIDTH,
} from "@/constants/HijriCalendar";
import { EXPANDED_MIN_DP } from "@/hooks/useDeviceClass";

const space = (token: "screen" | "section") => Number(config.tokens.space[token].val);

/** The month column's width in a row of this width, as flex lays it out. */
const monthColumnWidth = (windowWidth: number) => {
  const row = windowWidth - 2 * space("screen") - space("section");
  const share =
    (row * EXPANDED_COLUMN_FLEX.MONTH) / (EXPANDED_COLUMN_FLEX.MONTH + EXPANDED_COLUMN_FLEX.DAY);
  return {
    row,
    month: Math.min(Math.max(share, EXPANDED_MONTH_WIDTH.MIN), EXPANDED_MONTH_WIDTH.MAX),
  };
};

describe("Hijri calendar expanded columns", () => {
  it("keeps a day cell at the 44 pt touch floor on the narrowest expanded screen", () => {
    expect(DAY_CELL_MIN_WIDTH).toBeGreaterThanOrEqual(Number(config.tokens.size.target.val));
    const { row, month } = monthColumnWidth(EXPANDED_MIN_DP);
    expect(month / DAYS_PER_WEEK).toBeGreaterThanOrEqual(DAY_CELL_MIN_WIDTH);
    // The day's column keeps room for its text beside the month.
    expect(row - month).toBeGreaterThan(month / 2);
  });

  it("caps the month at seven phone cells on a wide screen", () => {
    expect(monthColumnWidth(1366).month).toBe(EXPANDED_MONTH_WIDTH.MAX);
  });
});

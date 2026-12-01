import config from "../../../tamagui.config";
import { DAYS_PER_WEEK, EXPANDED_MONTH_WIDTH } from "@/constants/HijriCalendar";

describe("Hijri calendar expanded columns", () => {
  // The screen test asserts the month column renders this minimum.
  it("floors the month column at a 44 pt touch target per day", () => {
    expect(EXPANDED_MONTH_WIDTH.MIN / DAYS_PER_WEEK).toBeGreaterThanOrEqual(
      Number(config.tokens.size.target.val)
    );
  });
});

/**
 * @jest-environment ./src/test-helpers/newYorkEnvironment.js
 */
import { clockTarget } from "@/stores/playbackTimer";

// New York skips 2:00 to 3:00 on 14 March 2027.
describe("a clock time on the night the clocks go forward", () => {
  it("runs in a zone that skips the hour", () => {
    expect(new Date(2027, 2, 14, 2, 30).getHours()).toBe(3);
  });

  it("stops at 3:00 for a time the clock skips, not an hour later", () => {
    const now = new Date(2027, 2, 14, 0, 30).getTime();

    expect(clockTarget(2, 30, now).at).toBe(new Date(2027, 2, 14, 3, 0).getTime());
  });
});

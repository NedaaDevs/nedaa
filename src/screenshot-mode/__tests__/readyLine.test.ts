import { SCREENSHOT_READY_LOG, SCREENSHOT_STAGE } from "@/constants/Screenshot";
import { formatReadyLine, parseReadyLine } from "@/screenshot-mode/readyLine";

describe("the ready log line", () => {
  it("is the token alone for a ready shot with no clock", () => {
    expect(formatReadyLine({ token: "t1", stage: SCREENSHOT_STAGE.READY })).toBe(
      `${SCREENSHOT_READY_LOG} t1`
    );
  });

  it("carries a later stage, then the clock", () => {
    const line = formatReadyLine({
      token: "t1",
      stage: SCREENSHOT_STAGE.STEPS_DONE,
      clock: "06:06",
    });
    expect(line).toBe(`${SCREENSHOT_READY_LOG} t1 ${SCREENSHOT_STAGE.STEPS_DONE} clock=06:06`);
  });

  it.each([
    { token: "t1", stage: SCREENSHOT_STAGE.READY },
    { token: "t1", stage: SCREENSHOT_STAGE.READY, clock: "10:46" },
    { token: "t-2", stage: SCREENSHOT_STAGE.STEPS_FAILED, clock: "04:24" },
  ])("reads back what it wrote: $token $stage $clock", (ready) => {
    expect(parseReadyLine(`${formatReadyLine(ready)}\r`)).toEqual(ready);
  });

  it.each([
    "[screenshot] navigating to /qibla",
    "[screenshot-ready]",
    "[screenshot-ready] t1 rested",
    "[screenshot-ready] t1 clock=9:41",
    "[screenshot-ready] t1 steps-done steps-done",
    "[screenshot-ready] clock=10:46",
    "[screenshot-ready] t1 clock=24:00",
    "[screenshot-ready] t1 clock=12:60",
  ])("reads %j as no ready line", (line) => {
    expect(parseReadyLine(line)).toBeNull();
  });
});

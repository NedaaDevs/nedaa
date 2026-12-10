import { act, renderHook } from "@testing-library/react-native";

import { useClockOverride } from "@/hooks/useTodayClock";
import {
  SCREENSHOT_NOW_MS,
  pinScreenshotMoment,
  runScreenshotClock,
  screenshotNow,
  stopScreenshotClock,
} from "@/screenshot-mode/clock";

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  pinScreenshotMoment(SCREENSHOT_NOW_MS);
  stopScreenshotClock();
  jest.useRealTimers();
});

describe("the screenshot clock", () => {
  it("holds the pinned moment until a film runs it", () => {
    jest.advanceTimersByTime(5000);
    expect(screenshotNow()?.getTime()).toBe(SCREENSHOT_NOW_MS);
  });

  it("advances from the pinned moment once run, and redraws its readers", async () => {
    const { result } = await renderHook(() => useClockOverride());
    runScreenshotClock();
    await act(() => jest.advanceTimersByTime(3000));

    expect(screenshotNow()?.getTime()).toBe(SCREENSHOT_NOW_MS + 3000);
    expect(result.current?.getTime()).toBe(SCREENSHOT_NOW_MS + 3000);
  });

  it("returns to the pinned moment when stopped", () => {
    runScreenshotClock();
    jest.advanceTimersByTime(2000);
    stopScreenshotClock();
    expect(screenshotNow()?.getTime()).toBe(SCREENSHOT_NOW_MS);
  });

  it("holds a scenario's moment once pinned, and runs a film from it", async () => {
    const moment = Date.parse("2027-02-28T17:10:00+03:00");
    const { result } = await renderHook(() => useClockOverride());
    await act(() => pinScreenshotMoment(moment));
    expect(result.current?.getTime()).toBe(moment);

    runScreenshotClock();
    jest.advanceTimersByTime(2000);
    expect(screenshotNow()?.getTime()).toBe(moment + 2000);
  });
});

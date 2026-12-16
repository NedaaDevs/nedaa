import { AccessibilityInfo } from "react-native";
import { act, render } from "@testing-library/react-native";

import { A11Y_FLAG_EVENT } from "@/constants/Accessibility";
import { accessibilityFlagNow, primeAccessibilityFlag } from "@/hooks/useAccessibilityFlag";
import { reducedMotionNow, useReducedMotion } from "@/hooks/useReducedMotion";

const results: boolean[] = [];
const Probe = () => {
  results.push(useReducedMotion());
  return null;
};

const latest = () => results[results.length - 1];

let handler: ((enabled: boolean) => void) | undefined;
let remove: jest.Mock;

const renderProbe = () => render(<Probe />);

beforeEach(() => {
  results.length = 0;
  handler = undefined;
  remove = jest.fn();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((
    _event: string,
    fn: (enabled: boolean) => void
  ) => {
    handler = fn;
    return { remove } as never;
  }) as never);
});

afterEach(() => jest.restoreAllMocks());

describe("useReducedMotion", () => {
  it("starts false before the query resolves", async () => {
    await renderProbe();

    expect(results[0]).toBe(false);
  });

  it("reports the setting the device reports", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    await renderProbe();

    expect(latest()).toBe(true);
  });

  it("follows a change while mounted", async () => {
    await renderProbe();
    expect(latest()).toBe(false);

    await act(() => handler?.(true));

    expect(latest()).toBe(true);
  });

  // A remount starts from what is known, so no first frame animates by mistake.
  it("starts a fresh mount from the last known setting", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const first = await renderProbe();
    await first.unmount();
    results.length = 0;
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockReturnValue(new Promise(() => {}));

    await renderProbe();

    expect(results[0]).toBe(true);
  });

  it("unsubscribes on unmount", async () => {
    const tree = await renderProbe();

    await tree.unmount();

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("subscribes to the reduce-motion event", async () => {
    await renderProbe();

    expect(AccessibilityInfo.addEventListener).toHaveBeenCalledWith(
      "reduceMotionChanged",
      expect.any(Function)
    );
  });
});

describe("the setting read outside a render", () => {
  it("is the last value the device reported", async () => {
    await renderProbe();
    await act(() => handler?.(true));

    expect(reducedMotionNow()).toBe(true);
  });

  // Nothing here reads the screen reader, so its setting starts unknown.
  it("is undefined until the device reports one", async () => {
    let report: (enabled: boolean) => void = () => undefined;
    const pending = new Promise<boolean>((done) => (report = done));
    primeAccessibilityFlag(() => pending, A11Y_FLAG_EVENT.SCREEN_READER);
    expect(accessibilityFlagNow(A11Y_FLAG_EVENT.SCREEN_READER)).toBeUndefined();

    await act(async () => report(false));

    expect(accessibilityFlagNow(A11Y_FLAG_EVENT.SCREEN_READER)).toBe(false);
  });
});

import { useEffect } from "react";
import { render } from "@testing-library/react-native";

import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { COUNT_SURFACE, useCountFeedback, type CountSurface } from "@/hooks/useCountFeedback";
import { HAPTIC, clearHaptics, firedHaptics } from "@/test-helpers/hapticMock";
import { COUNT_CHANGE, type CountChange } from "@/utils/countFeedback";

jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

let feel: (change: CountChange) => void;

const Probe = ({ arrivals, surface }: { arrivals: number; surface: CountSurface }) => {
  const latest = useCountFeedback(arrivals, surface);
  useEffect(() => {
    feel = latest;
  });
  return null;
};

/** The reader, and Focus pushed over it while `focus` is set. */
const Screens = ({ arrivals, focus }: { arrivals: number; focus: boolean }) => (
  <>
    <Probe arrivals={arrivals} surface={COUNT_SURFACE.READER} />
    {focus ? <Probe arrivals={arrivals} surface={COUNT_SURFACE.FOCUS} /> : null}
  </>
);

const selections = () => HAPTIC[HAPTIC_FEEDBACK.SELECTION].mock.calls.length;

beforeEach(clearHaptics);

describe("useCountFeedback", () => {
  it("ticks once as the session's own move lands, and not on mount", async () => {
    const view = await render(<Probe arrivals={4} surface={COUNT_SURFACE.READER} />);
    expect(firedHaptics()).toEqual([]);
    await view.rerender(<Probe arrivals={5} surface={COUNT_SURFACE.READER} />);
    expect(selections()).toBe(1);
    await view.rerender(<Probe arrivals={5} surface={COUNT_SURFACE.READER} />);
    expect(selections()).toBe(1);
  });

  it("ticks once for an arrival while Focus is open over the reader", async () => {
    const view = await render(<Screens arrivals={0} focus />);
    await view.rerender(<Screens arrivals={1} focus />);
    expect(firedHaptics()).toEqual([HAPTIC_FEEDBACK.SELECTION]);
    expect(selections()).toBe(1);
  });

  it("gives the tick back to the reader once Focus closes", async () => {
    const view = await render(<Screens arrivals={0} focus />);
    await view.rerender(<Screens arrivals={0} focus={false} />);
    await view.rerender(<Screens arrivals={1} focus={false} />);
    expect(selections()).toBe(1);
  });

  it.each([
    [{ kind: COUNT_CHANGE.ADD, by: 1, left: 5 }, HAPTIC_FEEDBACK.LIGHT],
    [{ kind: COUNT_CHANGE.ADD, by: 10, left: 3 }, HAPTIC_FEEDBACK.SUCCESS],
    [{ kind: COUNT_CHANGE.UNDO }, HAPTIC_FEEDBACK.RIGID],
    [{ kind: COUNT_CHANGE.STEP }, HAPTIC_FEEDBACK.SELECTION],
  ] as const)("plays %o as %s", async (change, expected) => {
    await render(<Probe arrivals={0} surface={COUNT_SURFACE.READER} />);
    feel(change);
    expect(firedHaptics()).toEqual([expected]);
  });
});

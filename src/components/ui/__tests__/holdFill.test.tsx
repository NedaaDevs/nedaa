import { render } from "@testing-library/react-native";
import { ReduceMotion, withTiming } from "react-native-reanimated";

import { Fill } from "@/components/ui/hold-to-confirm/Fill";

// Records each value the fill's progress is set to, in order.
const mockSets: unknown[] = [];
jest.mock("react-native-reanimated", () => {
  const mock = jest.requireActual("@/test-helpers/reanimatedMock");
  return {
    ...mock,
    __esModule: true,
    useSharedValue: (initial: unknown) => {
      const box = mock.useSharedValue(initial);
      // One wrapper per box, so the fill's effect keeps a stable value.
      const [recorded] = jest.requireActual("react").useState(() => ({
        get: box.get,
        set: (next: unknown) => {
          mockSets.push(next);
          box.set(next);
        },
      }));
      return recorded;
    },
  };
});

const HOLD_MS = 600;
const DRAIN_MS = 150;
/** Where the bar stands partway through draining. */
const MID_DRAIN = 0.4;

const fill = (holding: boolean) => (
  <Fill holding={holding} durationMs={HOLD_MS} color="red" drainMs={DRAIN_MS} />
);

beforeEach(() => {
  mockSets.length = 0;
  jest.mocked(withTiming).mockClear();
  // The drain lands partway, as if the finger came back before it emptied.
  jest
    .mocked(withTiming)
    .mockImplementation((value, config) => (config?.duration === DRAIN_MS ? MID_DRAIN : value));
});

afterEach(() => {
  jest.mocked(withTiming).mockImplementation((value) => value);
});

describe("Fill", () => {
  it("starts each hold empty, even pressed again while it drains", async () => {
    const { rerender } = await render(fill(true));
    await rerender(fill(false));
    expect(mockSets.at(-1)).toBe(MID_DRAIN);
    mockSets.length = 0;

    await rerender(fill(true));

    expect(mockSets).toEqual([0, 1]);
  });

  it("runs the hold under Reduce Motion, since it shows the time left", async () => {
    await render(fill(true));

    expect(withTiming).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ duration: HOLD_MS, reduceMotion: ReduceMotion.Never })
    );
  });

  it("lets Reduce Motion snap the drain", async () => {
    const { rerender } = await render(fill(true));
    await rerender(fill(false));

    expect(withTiming).toHaveBeenLastCalledWith(0, { duration: DRAIN_MS });
  });
});

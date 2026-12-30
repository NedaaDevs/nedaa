import { renderHook } from "@testing-library/react-native";

import { COAST_STEP_MAX_MS } from "@/components/quran/engine/coastHandOver";
import { useContinuousPan } from "@/components/quran/engine/useContinuousPan";

// A small UI thread. Each set is one frame: a set to an equal value is
// dropped, and a reaction runs once for a value it reads that changed. A decay
// reports its value on every step, moved or not; its first step, after the
// gesture's callback returns, has not moved it.
type Value<T> = { get: () => T; set: (next: T | Decay) => void };
type Decay = {
  decay: { velocity: number; clamp: [number, number] };
  done: (finished: boolean) => void;
};
type Reaction = { reads: Set<object>; run: () => void };
const mockReactions: Reaction[] = [];
const mockDecays = new Map<object, Decay>();
const mockQueued: (() => void)[] = [];
let mockReads: Set<object> | null = null;
const mockReport = (value: object) =>
  mockReactions.filter((reaction) => reaction.reads.has(value)).forEach(({ run }) => run());
const mockValue = <T,>(start: T): Value<T> => {
  let now = start;
  const value: Value<T> = {
    get: () => {
      mockReads?.add(value);
      return now;
    },
    set: (next) => {
      if (next && typeof next === "object" && "decay" in next) {
        mockDecays.set(value, next);
        mockQueued.push(() => mockReport(value));
        return;
      }
      if (next === now) return;
      now = next as T;
      mockReport(value);
    },
  };
  return value;
};
jest.mock("react-native-reanimated", () => {
  const { useState } = jest.requireActual<typeof import("react")>("react");
  return {
    useSharedValue: <T,>(start: T) => useState(() => mockValue(start))[0],
    useAnimatedReaction: <T,>(read: () => T, react: (next: T) => void) => {
      useState(() => {
        const reaction: Reaction = { reads: new Set(), run: () => {} };
        const take = () => {
          mockReads = reaction.reads;
          const next = read();
          mockReads = null;
          return next;
        };
        take();
        reaction.run = () => react(take());
        mockReactions.push(reaction);
      });
    },
    withDecay: (decay: Decay["decay"], done: (finished: boolean) => void) => ({
      decay,
      done,
    }),
    cancelAnimation: (value: object) => {
      const running = mockDecays.get(value);
      mockDecays.delete(value);
      running?.done(false);
    },
    scrollTo: jest.fn(),
  };
});
jest.mock("react-native-worklets", () => ({ scheduleOnUI: (fn: () => void) => fn() }));
type Config = {
  onBegin: () => void;
  onActivate: (e: { translationY: number }) => void;
  onUpdate: (e: { translationY: number }) => void;
  onDeactivate: (e: { canceled: boolean; velocityY: number }) => void;
  onFinalize: () => void;
};
jest.mock("react-native-gesture-handler", () => ({ usePanGesture: (config: Config) => config }));

const END = 10_000;
const FRAME_MS = 16;

const setUp = async (glide: number | null, from = 1000) => {
  const scroll = {
    animatedRef: {} as never,
    glideTarget: mockValue(0),
    interacting: mockValue(false),
    liveOffset: mockValue(from),
  };
  const { result } = await renderHook(() => useContinuousPan(scroll as never, END, true, glide));
  const pan = result.current.gesture as unknown as Config;
  const { touchScrolled, shiftBy } = result.current;
  let clock = 0;
  jest.spyOn(Date, "now").mockImplementation(() => clock);
  // A drag of `by` points down the column, let go at `velocityY`; the decay's
  // first report lands `lateMs` after the release.
  const flick = (by: number, velocityY: number, lateMs = 1) => {
    pan.onBegin();
    pan.onActivate({ translationY: 0 });
    pan.onUpdate({ translationY: -by });
    pan.onDeactivate({ canceled: false, velocityY });
    pan.onFinalize();
    clock += lateMs;
    mockQueued.splice(0).forEach((report) => report());
  };
  const running = () => [...mockDecays.entries()][0] as [Value<number>, Decay];
  // One frame of the coast, moving it at `speed` points a second.
  const coast = (speed: number) => {
    const [offset] = running();
    clock += FRAME_MS;
    offset.set(offset.get() + (speed * FRAME_MS) / 1000);
  };
  // A decay step that does not move the column.
  const still = (ms = 1) => {
    const [offset] = running();
    clock += ms;
    mockReport(offset);
  };
  // The decay ends on its own, as it does at the column's top or end.
  const runOut = () => {
    const [offset, decay] = running();
    mockDecays.delete(offset);
    decay.done(true);
  };
  return {
    scroll,
    pan,
    touchScrolled,
    shiftBy,
    flick,
    coast,
    still,
    runOut,
    coasting: () => mockDecays.size > 0,
  };
};

afterEach(() => {
  mockReactions.length = 0;
  mockDecays.clear();
  mockQueued.length = 0;
  jest.restoreAllMocks();
});

describe("the coast after a drag", () => {
  it("hands over to the glide once it slows to the glide's own speed, from where it is", async () => {
    const { scroll, flick, coast, coasting } = await setUp(25);
    flick(100, -900);
    expect(coasting()).toBe(true);
    coast(900);
    coast(300);
    expect(scroll.interacting.get()).toBe(true);
    coast(24);
    expect(coasting()).toBe(false);
    expect(scroll.interacting.get()).toBe(false);
    expect(scroll.glideTarget.get()).toBeCloseTo(1100 + (1224 * FRAME_MS) / 1000);
  });

  it("slows an upward flick to 20 points a second first", async () => {
    const { scroll, flick, coast } = await setUp(25);
    flick(-100, 900);
    coast(-25);
    expect(scroll.interacting.get()).toBe(true);
    coast(-19);
    expect(scroll.interacting.get()).toBe(false);
  });

  it("measures a stalled frame as the one step the decay took", async () => {
    const { scroll, flick, coasting } = await setUp(25);
    flick(100, -900);
    const [offset] = [...mockDecays.keys()] as Value<number>[];
    jest.mocked(Date.now).mockReturnValue(Date.now() + 200);
    offset.set(offset.get() + (60 * COAST_STEP_MAX_MS) / 1000);
    expect(coasting()).toBe(true);
    expect(scroll.interacting.get()).toBe(true);
  });

  it("resumes the glide at once from a drag let go with no flick", async () => {
    const { scroll, flick, coasting } = await setUp(13);
    flick(100, 0);
    expect(coasting()).toBe(false);
    expect(scroll.interacting.get()).toBe(false);
    expect(scroll.glideTarget.get()).toBe(1100);
  });

  it("lets a flick coast out in full with no glide", async () => {
    const { scroll, flick, coast, coasting } = await setUp(null);
    flick(100, -900);
    coast(5);
    expect(coasting()).toBe(true);
    expect(scroll.interacting.get()).toBe(true);
  });

  it.each([
    ["while the glide plays", 25],
    ["with no glide", null],
  ])("keeps a flick coasting through a report that has not moved, %s", async (_, glide) => {
    const { scroll, flick, coast, still, coasting } = await setUp(glide);
    flick(100, -900);
    expect(coasting()).toBe(true);
    still();
    expect(coasting()).toBe(true);
    expect(scroll.interacting.get()).toBe(true);
    coast(800);
    expect(coasting()).toBe(true);
  });

  it.each([
    ["the top of page 1", 0, -100, 900],
    ["the end of page 604", END, 100, -900],
  ])("ends the hold at %s, where the flick cannot move", async (_, from, by, velocityY) => {
    for (const glide of [25, null]) {
      const { scroll, flick, still, runOut, coasting } = await setUp(glide, from);
      flick(by, velocityY);
      still();
      expect(coasting()).toBe(true);
      runOut();
      expect(scroll.interacting.get()).toBe(false);
      jest.restoreAllMocks();
    }
  });

  it("stops the coast at a new touch", async () => {
    const { scroll, pan, flick, coasting } = await setUp(13);
    flick(100, -900);
    pan.onBegin();
    expect(coasting()).toBe(false);
    expect(scroll.interacting.get()).toBe(true);
  });
});

it("coasts on as a page above gets a little taller", async () => {
  const { flick, coast, still, coasting, shiftBy } = await setUp(60);
  flick(100, -900);
  coast(900);
  // Half a point in a frame, taken for the coast's own move, reads as a stop.
  still(FRAME_MS);
  shiftBy(0.5);
  coast(900);
  expect(coasting()).toBe(true);
});

describe("a drag while the pages above take another height", () => {
  it("reaches the column's end after they get shorter, and no further", async () => {
    const { scroll, pan, shiftBy } = await setUp(null, END - 100);
    pan.onBegin();
    pan.onActivate({ translationY: 0 });
    shiftBy(-300);
    pan.onUpdate({ translationY: -5000 });
    expect(scroll.glideTarget.get()).toBe(END);
  });

  it("stops at the column's end after they get taller", async () => {
    const { scroll, pan, shiftBy } = await setUp(null, END - 100);
    pan.onBegin();
    pan.onActivate({ translationY: 0 });
    shiftBy(300);
    pan.onUpdate({ translationY: -5000 });
    expect(scroll.glideTarget.get()).toBe(END);
  });

  it("reaches the column's top after they get taller", async () => {
    const { scroll, pan, shiftBy } = await setUp(null, 100);
    pan.onBegin();
    pan.onActivate({ translationY: 0 });
    shiftBy(300);
    pan.onUpdate({ translationY: 5000 });
    expect(scroll.glideTarget.get()).toBe(0);
  });

  it("coasts to the column's own end", async () => {
    const { pan, shiftBy } = await setUp(null, 5000);
    pan.onBegin();
    pan.onActivate({ translationY: 0 });
    shiftBy(300);
    pan.onUpdate({ translationY: -10 });
    pan.onDeactivate({ canceled: false, velocityY: -2000 });
    const [[, coasting]] = [...mockDecays.entries()];
    expect(coasting.decay.clamp[1]).toBe(END - 300);
  });

  it("coasts to the top past a page that gets taller on the way, and stops there", async () => {
    const { scroll, flick, coast, shiftBy, coasting } = await setUp(null, 200);
    flick(-10, 2000);
    shiftBy(300);
    coast(-15_000);
    expect(scroll.glideTarget.get()).toBe(250);
    expect(coasting()).toBe(true);
    const [[, running]] = [...mockDecays.entries()];
    expect(running.decay.clamp[0]).toBeLessThanOrEqual(-300);
    coast(-20_000);
    expect(scroll.glideTarget.get()).toBe(0);
    expect(coasting()).toBe(false);
    expect(scroll.interacting.get()).toBe(false);
  });

  it("hands the glide an offset inside the column", async () => {
    const { scroll, pan, shiftBy } = await setUp(20, 100);
    pan.onBegin();
    pan.onActivate({ translationY: 0 });
    pan.onUpdate({ translationY: 50 });
    shiftBy(-300);
    pan.onDeactivate({ canceled: false, velocityY: 0 });
    expect(scroll.glideTarget.get()).toBe(0);
  });
});

describe("a drag after a coast past a page that got taller", () => {
  const coastedOn = async () => {
    const column = await setUp(null);
    column.flick(10, -2000);
    column.shiftBy(300);
    column.coast(1000);
    column.runOut();
    const shown = column.scroll.glideTarget.get();
    column.scroll.liveOffset.set(shown);
    column.pan.onBegin();
    column.pan.onActivate({ translationY: 0 });
    return { ...column, shown };
  };

  it("starts from where the column shows", async () => {
    const { scroll, shown } = await coastedOn();
    expect(scroll.glideTarget.get()).toBe(shown);
  });

  it("coasts from there when let go before it moves", async () => {
    const { scroll, pan, coast, shown } = await coastedOn();
    pan.onDeactivate({ canceled: false, velocityY: -2000 });
    coast(1000);
    expect(scroll.glideTarget.get()).toBe(shown + FRAME_MS);
  });
});

describe("the touch in hand", () => {
  it("says it scrolled from the drag's start until the next touch", async () => {
    const { pan, touchScrolled } = await setUp(null);
    pan.onBegin();
    expect(touchScrolled.get()).toBe(false);
    pan.onActivate({ translationY: 0 });
    expect(touchScrolled.get()).toBe(true);
    pan.onUpdate({ translationY: -200 });
    expect(touchScrolled.get()).toBe(true);
    // A long press may still be reading the page as the finger lifts.
    pan.onFinalize();
    expect(touchScrolled.get()).toBe(true);
    pan.onBegin();
    expect(touchScrolled.get()).toBe(false);
  });

  it("moves the column at once for a page above, after the finger lifts", async () => {
    const { pan, scroll, shiftBy } = await setUp(null);
    pan.onBegin();
    pan.onActivate({ translationY: 0 });
    pan.onDeactivate({ canceled: true, velocityY: 0 });
    pan.onFinalize();
    shiftBy(50);
    expect(scroll.liveOffset.get()).toBe(1050);
  });

  it("says a touch that stops the coast and stays still did not scroll", async () => {
    const { pan, flick, touchScrolled } = await setUp(13);
    flick(100, -900);
    pan.onBegin();
    expect(touchScrolled.get()).toBe(false);
  });
});

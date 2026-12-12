import type { SharedValue } from "react-native-reanimated";

import { applyBarCommand } from "@/components/ui/tab-bar-item/scroll";
import { TAB_BAR_COLLAPSE } from "@/constants/TabBar";
import type { TabBarScroll } from "@/contexts/TabBarScrollContext";
import { TextSize } from "@/enums/app";
import {
  BAR_COMMAND,
  SCROLL_EVENT,
  START_TRACK,
  stepTabBarScroll,
  tabBarMayCollapse,
  type BarCommand,
  type BarState,
  type ScrollEventType,
  type ScrollTrack,
} from "@/utils/tabBarScroll";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const { TOP_OFFSET, COLLAPSE_TRAVEL, EXPAND_TRAVEL, REST_MS, SHORT_CONTENT_SLACK } =
  TAB_BAR_COLLAPSE;

const VIEWPORT = 700;
const LONG = 3000;

type Step = { type: ScrollEventType; offset?: number; content?: number; at?: number };

/** Feeds the events in order; the bar follows each command. */
const run = (steps: readonly Step[], start: Partial<BarState> = {}) => {
  let track: ScrollTrack = START_TRACK;
  let bar: BarState = { collapsed: false, restUntil: 0, ...start };
  let offset = 0;
  const commands: BarCommand[] = [];
  for (const step of steps) {
    offset = step.offset ?? offset;
    const now = step.at ?? 0;
    const next = stepTabBarScroll(
      track,
      {
        type: step.type,
        offset,
        contentHeight: step.content ?? LONG,
        viewportHeight: VIEWPORT,
        now,
      },
      bar
    );
    track = next.track;
    commands.push(next.command);
    bar = applied(bar, next.command, now);
  }
  return { commands, bar, last: commands[commands.length - 1] };
};

/** A plain value behind the shared-value surface the command writes to. */
const held = <T>(value: T) => {
  let current = value;
  return {
    get: () => current,
    set: (next: T) => {
      current = next;
    },
  } as unknown as SharedValue<T>;
};

/** The bar's state after the production command runs over it. */
const applied = (state: BarState, command: BarCommand, now: number): BarState => {
  const bar = {
    // The fold at rest where the state puts it.
    progress: held(state.collapsed ? 1 : 0),
    collapsed: held(state.collapsed),
    restUntil: held(state.restUntil),
    enabled: held(true),
    reduced: held(false),
  } as unknown as TabBarScroll;
  applyBarCommand(bar, command, now);
  return { collapsed: bar.collapsed.get(), restUntil: bar.restUntil.get() };
};

const drag = (offset: number): Step => ({ type: SCROLL_EVENT.BEGIN_DRAG, offset });
const scroll = (offset: number, at = 0): Step => ({ type: SCROLL_EVENT.SCROLL, offset, at });

// A finger drags down from 200 far enough to close the bar.
const collapsedAt = (offset: number) => [drag(200), scroll(offset)];

describe("stepTabBarScroll", () => {
  describe("closing", () => {
    it.each([
      ["48 pt down past 120", [drag(200), scroll(220), scroll(200 + COLLAPSE_TRAVEL)], true],
      ["47 pt down past 120", [drag(200), scroll(200 + COLLAPSE_TRAVEL - 1)], false],
      // The travel counts from the drag's start, below the line.
      ["48 pt down that ends at 120", [drag(72), scroll(TOP_OFFSET)], false],
      ["48 pt down that ends at 121", [drag(73), scroll(TOP_OFFSET + 1)], true],
    ])("%s → closed: %s", (_name, steps, closed) => {
      expect(run(steps).bar.collapsed).toBe(closed);
    });

    it("counts the travel from the last turn, not from the drag's start", () => {
      // 40 down, 10 up, then 47 down: 77 since the drag, 47 since the turn.
      const { bar } = run([drag(200), scroll(240), scroll(230), scroll(230 + COLLAPSE_TRAVEL - 1)]);
      expect(bar.collapsed).toBe(false);
    });

    it("closes once; further travel down sends nothing", () => {
      const { commands } = run([drag(200), scroll(260), scroll(400), scroll(600)]);
      expect(commands.filter((c) => c === BAR_COMMAND.COLLAPSE)).toHaveLength(1);
    });
  });

  describe("opening", () => {
    it("opens after 24 pt of upward travel", () => {
      const { bar } = run([...collapsedAt(400), scroll(400 - EXPAND_TRAVEL)]);
      expect(bar.collapsed).toBe(false);
    });

    it("stays closed after 23 pt up", () => {
      const { bar } = run([...collapsedAt(400), scroll(400 - EXPAND_TRAVEL + 1)]);
      expect(bar.collapsed).toBe(true);
    });

    // 48 down and 24 up, so a jitter at the turn cannot flicker the bar.
    it("does not flicker on a small back-and-forth at the turn", () => {
      const { commands } = run([
        ...collapsedAt(400),
        scroll(390),
        scroll(400),
        scroll(385),
        scroll(395),
      ]);
      expect(commands.slice(2)).toEqual(Array(4).fill(BAR_COMMAND.NONE));
    });

    it("needs 48 pt down again after opening on the way up", () => {
      const { bar } = run([...collapsedAt(400), scroll(370), scroll(370 + COLLAPSE_TRAVEL - 1)]);
      expect(bar.collapsed).toBe(false);
    });

    // Downward, so no upward travel opens it: the line alone does.
    it.each([TOP_OFFSET, 40, -30])("opens at once at offset %d, near the top", (offset) => {
      const { bar } = run([drag(offset - 5), scroll(offset)], { collapsed: true });
      expect(bar.collapsed).toBe(false);
    });
  });

  describe("rest", () => {
    it("asks for the delayed open when the finger lifts with the bar closed", () => {
      const { last } = run([...collapsedAt(400), { type: SCROLL_EVENT.END_DRAG }]);
      expect(last).toBe(BAR_COMMAND.REST);
    });

    it("asks for it again when momentum ends", () => {
      const { commands } = run([
        ...collapsedAt(400),
        { type: SCROLL_EVENT.END_DRAG, at: 0 },
        { type: SCROLL_EVENT.MOMENTUM_BEGIN, at: 0 },
        scroll(600, 100),
        { type: SCROLL_EVENT.MOMENTUM_END, at: 300 },
      ]);
      expect(commands.slice(2)).toEqual([
        BAR_COMMAND.REST,
        // Momentum is a new scroll, so it replaces the delayed open.
        BAR_COMMAND.HOLD,
        BAR_COMMAND.NONE,
        BAR_COMMAND.REST,
      ]);
    });

    it("holds the bar closed when a new drag starts within the delay", () => {
      const { last, bar } = run([
        ...collapsedAt(400),
        { type: SCROLL_EVENT.END_DRAG, at: 0 },
        { ...drag(400), at: REST_MS - 1 },
      ]);
      expect(last).toBe(BAR_COMMAND.HOLD);
      expect(bar.collapsed).toBe(true);
    });

    it("leaves the bar open when the new drag comes after the delay", () => {
      const { last, bar } = run([
        ...collapsedAt(400),
        { type: SCROLL_EVENT.END_DRAG, at: 0 },
        { ...drag(400), at: REST_MS },
      ]);
      expect(last).toBe(BAR_COMMAND.NONE);
      expect(bar.collapsed).toBe(false);
    });

    it("holds the bar closed while a fling caught by a touch ends", () => {
      // iOS: the touch begins a drag, then the caught fling reports its end.
      const { commands, bar } = run([
        ...collapsedAt(400),
        { type: SCROLL_EVENT.END_DRAG, at: 0 },
        { type: SCROLL_EVENT.MOMENTUM_BEGIN, at: 0 },
        scroll(600, 100),
        { ...drag(600), at: 200 },
        { type: SCROLL_EVENT.MOMENTUM_END, offset: 600, at: 210 },
        scroll(700, 260),
      ]);
      expect(commands.slice(-2)).toEqual([BAR_COMMAND.NONE, BAR_COMMAND.NONE]);
      expect(bar.collapsed).toBe(true);
    });

    it("asks for nothing when the finger lifts with the bar open", () => {
      const { last } = run([drag(200), scroll(210), { type: SCROLL_EVENT.END_DRAG }]);
      expect(last).toBe(BAR_COMMAND.NONE);
    });
  });

  describe("never closes", () => {
    it.each([
      ["content as tall as the view + 120", VIEWPORT + SHORT_CONTENT_SLACK],
      ["content shorter than the view", VIEWPORT - 100],
    ])("on %s", (_name, content) => {
      const { bar } = run([
        { type: SCROLL_EVENT.BEGIN_DRAG, offset: 0, content },
        { type: SCROLL_EVENT.SCROLL, offset: 200, content },
      ]);
      expect(bar.collapsed).toBe(false);
    });

    it("closes on content 1 pt taller than that", () => {
      const content = VIEWPORT + SHORT_CONTENT_SLACK + 1;
      const { bar } = run([
        { type: SCROLL_EVENT.BEGIN_DRAG, offset: 130, content },
        { type: SCROLL_EVENT.SCROLL, offset: 130 + COLLAPSE_TRAVEL, content },
      ]);
      expect(bar.collapsed).toBe(true);
    });

    // Auto-scroll, scroll-to-top and a restored position never start with a drag.
    it("on a programmatic scroll", () => {
      const { commands } = run([scroll(200), scroll(400), scroll(900)]);
      expect(commands).toEqual(Array(3).fill(BAR_COMMAND.NONE));
    });

    it("on a programmatic scroll after a drag ended without momentum", () => {
      const { bar } = run([
        drag(200),
        scroll(210),
        { type: SCROLL_EVENT.END_DRAG },
        scroll(400),
        scroll(900),
      ]);
      expect(bar.collapsed).toBe(false);
    });

    it("on a programmatic glide long after a drag ended without momentum", () => {
      // Android reports momentum for an animated scrollTo too.
      const later = TAB_BAR_COLLAPSE.FLING_GRACE_MS + 1;
      const { bar } = run([
        drag(200),
        scroll(210),
        { type: SCROLL_EVENT.END_DRAG, at: 0 },
        { type: SCROLL_EVENT.MOMENTUM_BEGIN, at: later },
        scroll(400, later),
        scroll(900, later),
      ]);
      expect(bar.collapsed).toBe(false);
    });

    it("cancels no delayed open on a programmatic scroll", () => {
      const { last } = run([
        ...collapsedAt(400),
        { type: SCROLL_EVENT.END_DRAG, at: 0 },
        scroll(900, 100),
      ]);
      expect(last).toBe(BAR_COMMAND.NONE);
    });
  });
});

describe("tabBarMayCollapse", () => {
  const open = {
    screenReader: false,
    textSize: TextSize.DEFAULT,
    fontScale: 1,
    covered: false,
    hidden: false,
    keyboard: false,
  };

  it("lets the bar close with nothing in the way", () => {
    expect(tabBarMayCollapse(open)).toBe(true);
  });

  it.each([
    ["a screen reader is on", { screenReader: true }],
    ["text is at the second-largest size", { textSize: TextSize.XLARGE }],
    ["text is at the largest size", { textSize: TextSize.MAX }],
    ["the system font scale is 1.3", { fontScale: 1.3 }],
    ["the system font scale is 2", { fontScale: 2 }],
    ["a cover holds the bar hidden", { covered: true }],
    ["the bar is hidden", { hidden: true }],
    ["the keyboard is up", { keyboard: true }],
  ])("keeps the bar open when %s", (_name, change) => {
    expect(tabBarMayCollapse({ ...open, ...change })).toBe(false);
  });

  it.each([
    ["text is large", { textSize: TextSize.LARGE }],
    ["the system font scale is 1.29", { fontScale: 1.29 }],
  ])("still lets it close when %s", (_name, change) => {
    expect(tabBarMayCollapse({ ...open, ...change })).toBe(true);
  });
});

import { PixelRatio } from "react-native";

import config from "../../../../../tamagui.config";
import {
  CLASSIC_RING,
  classicRingFor,
  dhikrTextCap,
  dhikrTextFloor,
  type ClassicRing,
} from "@/components/athkar/session/readerRoom";
import { dhikrLineHeight } from "@/components/athkar/AthkarTextDisplay";
import { EDGE_FADE_LENGTH } from "@/components/ui/edge-fade-scroll";
import { ringDiameter } from "@/components/ui/ring";
import { HORIZON_ARC, HORIZON_ARC_KIND } from "@/constants/AthkarHorizon";
import { ATHKAR_LOOK, ATHKAR_LOOK_IDS, type AthkarLookId } from "@/constants/AthkarLook";
import { isChooserShortScreen } from "@/constants/AthkarLookChooser";
import { SUBHA_SLAB, SUBHA_STRING, SUBHA_STRING_KIND, SUBHA_TENS } from "@/constants/AthkarSubha";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize, type TextSizeValue } from "@/enums/app";

// Window heights and safe-area insets, in points.
const WINDOWS = [
  { name: "iPhone SE", height: 667, top: 20 },
  { name: "6.1 inch", height: 852, top: 59 },
  { name: "6.9 inch", height: 956, top: 62 },
  { name: "iPad", height: 1180, top: 24 },
  { name: "fold inner", height: 951, top: 24 },
  { name: "fold outer", height: 678, top: 24 },
] as const;

// Measured on the iPhone SE captures, since the navigator and the dock lay
// them out: the large title and the period tabs take 160 pt under the status
// bar, 56 of them the tabs; the tab bar frame takes 85 pt above the bottom
// edge. The first-visit chooser's dock and its gaps take 311 pt; on a short
// screen the chooser drops the tabs and its dock takes 246 pt.
const PAGE_TOP = { TABS: 160, NO_TABS: 104 } as const;
const PAGE_BOTTOM = { TAB_BAR: 85, CHOOSER: 311, SHORT_CHOOSER: 246 } as const;

const LINE = dhikrLineHeight("headline");
const { size, space } = config.tokens;
const TARGET = size.target.val;

/** A text's natural height: its lines plus the fades at both ends. */
const natural = (lines: number, m: number) => lines * LINE * m + 2 * EDGE_FADE_LENGTH;
const DHIKR = { short: 1, ayatAlKursi: 14 } as const;

type Column = {
  above: number;
  /** Whether the undo row stays: a short screen's chooser takes it away. */
  below: (ring: ClassicRing, undo: boolean) => number;
  /** The Focus row and the next line, hidden while a look is tried. */
  foot: number;
  /** The text box takes all the room left, rather than its own height. */
  fills: boolean;
};

// Each look's parts outside its text, above and below it. Parts that hold
// text grow with the text size.
const LOOKS: Record<AthkarLookId, (m: number) => Column> = {
  [ATHKAR_LOOK.CLASSIC]: (m) => ({
    // The card's margin and padding, then the place row.
    above: space[3].val + space[2].val + TARGET,
    // The ring, the undo row and the card's padding.
    below: (ring, undo) => ringDiameter(ring, m) + (undo ? TARGET : 0) + space[1].val,
    // The Focus row, its status wrapping as the text grows, and the next line.
    foot: space[3].val + size[14].val * m + space[1].val + size[8].val * m,
    fills: true,
  }),
  [ATHKAR_LOOK.HORIZON]: (m) => ({
    above: space[3].val,
    // The count and the arc.
    below: () => TARGET + HORIZON_ARC[HORIZON_ARC_KIND.READER].HEIGHT,
    foot: space[3].val + size[7].val * m + space[2].val + TARGET + space[3].val,
    fills: true,
  }),
  [ATHKAR_LOOK.SUBHA]: (m) => ({
    // The knots, the stack's room, the rim's padding and the material's top.
    above: TARGET + SUBHA_SLAB.STACK_TOP + space[1.5].val + space[6].val,
    // Beads, their tens, the count, the material's foot and the rim.
    below: () =>
      SUBHA_STRING[SUBHA_STRING_KIND.READER].BEAD +
      space[3].val +
      SUBHA_TENS.SIZE +
      space[2].val +
      TARGET +
      space[4].val +
      space[1.5].val,
    foot: space[3].val + size[7].val * m + space[2].val + TARGET + space[3].val,
    fills: false,
  }),
};

/**
 * One look laid out as the page does it: the content keeps its own height, so
 * the text box takes its own height until the cap from the measured heights
 * bounds it. Each layout's heights feed the next, until nothing changes.
 */
const layOut = (
  look: AthkarLookId,
  view: number,
  m: number,
  lines: number,
  trying: boolean,
  short = false
) => {
  const column = LOOKS[look](m);
  const undo = !trying || !short;
  const floor = dhikrTextFloor(m, trying);
  const own = Math.max(natural(lines, m), floor);
  const others = (ring: ClassicRing) =>
    column.above + column.below(ring, undo) + (trying ? 0 : column.foot);
  const draw = (ring: ClassicRing, cap: number | undefined) => {
    const text = cap === undefined ? own : column.fills ? cap : Math.min(own, cap);
    return { view, text, content: others(ring) + text, ring };
  };
  let room = draw(CLASSIC_RING.FULL, undefined);
  let layouts = 1;
  for (; layouts < 6; layouts++) {
    const ring = look === ATHKAR_LOOK.CLASSIC ? classicRingFor(room, m) : room.ring;
    const next = draw(ring, dhikrTextCap(room, floor));
    if (next.text === room.text && next.ring === room.ring) break;
    room = next;
  }
  return { ...room, own, floor, left: view - others(room.ring), layouts };
};

const cases = WINDOWS.flatMap((window) =>
  [false, true].flatMap((trying) =>
    Object.values(TEXT_SIZE_MULTIPLIERS).flatMap((m) =>
      ATHKAR_LOOK_IDS.flatMap((look) =>
        Object.entries(DHIKR).map(([dhikr, lines]) => ({
          window,
          trying,
          chooser: trying ? "with the chooser" : "",
          m,
          look,
          dhikr,
          lines,
        }))
      )
    )
  )
);
const roomOf = (height: number, top: number, trying = false) => {
  if (!trying) return height - top - PAGE_TOP.TABS - PAGE_BOTTOM.TAB_BAR;
  return isChooserShortScreen(height)
    ? height - top - PAGE_TOP.NO_TABS - PAGE_BOTTOM.SHORT_CHOOSER
    : height - top - PAGE_TOP.TABS - PAGE_BOTTOM.CHOOSER;
};

describe("the dhikr's floor", () => {
  it.each(Object.values(TEXT_SIZE_MULTIPLIERS))(
    "holds three lines of the dhikr clear of both fades at text x%s",
    (m) => {
      expect(dhikrTextFloor(m) - 2 * EDGE_FADE_LENGTH).toBe(3 * LINE * m);
    }
  );

  it.each(Object.values(TEXT_SIZE_MULTIPLIERS))(
    "holds one line while a look is tried, at text x%s",
    (m) => {
      expect(dhikrTextFloor(m, true) - 2 * EDGE_FADE_LENGTH).toBeCloseTo(LINE * m, 6);
    }
  );
});

describe("the dhikr's text box", () => {
  it("has no cap until every height is measured", () => {
    const unmeasured = [
      { view: 0, content: 0, text: 0 },
      { view: 400, content: 0, text: 0 },
      { view: 400, content: 900, text: 0 },
    ];
    for (const room of unmeasured) expect(dhikrTextCap(room, 100)).toBeUndefined();
  });

  it("takes the room the rest of the page leaves", () => {
    // The rest takes 300 of a 500 pt page, so the text gets 200, however long it is.
    expect(dhikrTextCap({ view: 500, content: 900, text: 600 }, 100)).toBe(200);
    expect(dhikrTextCap({ view: 500, content: 350, text: 50 }, 100)).toBe(200);
  });

  it("never goes under the floor", () => {
    expect(dhikrTextCap({ view: 400, content: 900, text: 600 }, 120)).toBe(120);
  });

  describe("on a 3x screen", () => {
    beforeEach(() => jest.spyOn(PixelRatio, "get").mockReturnValue(3));
    afterEach(() => jest.restoreAllMocks());

    it("takes the pixel edge under its room", () => {
      // 500.2 - (900.3 - 600.4) = 200.3 pt, 600.9 px: the box takes 600 px.
      expect(dhikrTextCap({ view: 500.2, content: 900.3, text: 600.4 }, 100)).toBe(200);
      expect(dhikrTextCap({ view: 500, content: 900, text: 600 + 1 / 3 }, 100)).toBe(200 + 1 / 3);
    });

    it("keeps still while the rest of the page shrinks by under a pixel", () => {
      const cap = dhikrTextCap({ view: 500, content: 900, text: 600 }, 100);
      for (const swing of [-0.3, -0.1, -0.01]) {
        expect(dhikrTextCap({ view: 500, content: 900 + swing, text: 600 }, 100)).toBe(cap);
      }
    });
  });
});

describe("the dhikr's room in the reader", () => {
  it.each(cases)(
    "$window.name $chooser, text x$m, $look, $dhikr: the counter stays on screen unless the floor binds",
    ({ window, trying, m, look, lines }) => {
      const short = isChooserShortScreen(window.height);
      const laid = layOut(look, roomOf(window.height, window.top, trying), m, lines, trying, short);
      // The page settles within a few layouts.
      expect(laid.layouts).toBeLessThan(6);
      expect(laid.text).toBeGreaterThanOrEqual(laid.floor);
      // Past the view, the counter sits under the tab bar: only the floor may cause it.
      // Heights are compared to a tenth of a point; text sizes leave float residue.
      expect(laid.content - laid.view > 0.1).toBe(laid.left < laid.floor);
      // A long text scrolls inside its box rather than pushing the page.
      const room = Math.max(laid.left, laid.floor);
      // The box takes the pixel edge under its room.
      const expected = LOOKS[look](m).fills ? room : Math.min(laid.own, room);
      expect(laid.text).toBeLessThanOrEqual(expected + 1e-6);
      expect(laid.text).toBeGreaterThan(expected - 1 / PixelRatio.get());
    }
  );

  // At the largest text size with the chooser open, these outgrow the room
  // even without Classic's undo row: the page scrolls to the counter.
  const SCROLLS_AT_MAX: Record<string, AthkarLookId[]> = {
    "iPhone SE": [ATHKAR_LOOK.CLASSIC, ATHKAR_LOOK.SUBHA],
    "fold outer": [ATHKAR_LOOK.SUBHA],
    "6.1 inch": [ATHKAR_LOOK.CLASSIC],
  };
  const scrollsAtMax = (window: string, look: AthkarLookId) =>
    SCROLLS_AT_MAX[window]?.includes(look) ?? false;
  const chooserCases = (size: TextSizeValue) =>
    cases
      .filter(({ trying, m }) => trying && m === TEXT_SIZE_MULTIPLIERS[size])
      .map((row) => ({
        ...row,
        scrolls: size === TextSize.MAX && scrollsAtMax(row.window.name, row.look),
      }));

  it.each([...chooserCases(TextSize.DEFAULT), ...chooserCases(TextSize.MAX)])(
    "$window.name with the chooser, text x$m, $look, $dhikr: the counter shows above the chooser unless it scrolls ($scrolls)",
    ({ window, m, look, lines, scrolls }) => {
      const short = isChooserShortScreen(window.height);
      const laid = layOut(look, roomOf(window.height, window.top, true), m, lines, true, short);
      expect(laid.content - laid.view > 0.1).toBe(scrolls);
      // Where it scrolls, the dhikr is down to its one line.
      if (scrolls) expect(laid.text).toBe(laid.floor);
    }
  );

  it.each(cases.filter(({ look }) => look === ATHKAR_LOOK.CLASSIC))(
    "$window.name $chooser, text x$m, $dhikr: Classic keeps the full ring exactly when it leaves the floor",
    ({ window, trying, m, lines }) => {
      const view = roomOf(window.height, window.top, trying);
      const short = isChooserShortScreen(window.height);
      const laid = layOut(ATHKAR_LOOK.CLASSIC, view, m, lines, trying, short);
      const column = LOOKS[ATHKAR_LOOK.CLASSIC](m);
      const fullLeft =
        view -
        column.above -
        column.below(CLASSIC_RING.FULL, !trying || !short) -
        (trying ? 0 : column.foot);
      // The ring steps down for the reading floor, chooser or not.
      const full = fullLeft >= dhikrTextFloor(m);
      expect(laid.ring).toBe(full ? CLASSIC_RING.FULL : CLASSIC_RING.COMPACT);
    }
  );
});

describe("Classic's ring", () => {
  const ringOn = (height: number, top: number, m: number) =>
    layOut(ATHKAR_LOOK.CLASSIC, roomOf(height, top), m, DHIKR.ayatAlKursi, false);

  it("keeps the full ring on a tall phone at the default text size", () => {
    expect(ringOn(956, 62, 1).ring).toBe(CLASSIC_RING.FULL);
  });

  it("steps down on iPhone SE, and the page scrolls only for the rest", () => {
    const se = ringOn(667, 20, 1);
    expect(se.ring).toBe(CLASSIC_RING.COMPACT);
    expect(se.text).toBe(se.floor);
  });

  it("keeps the ring as drawn while a height is unmeasured", () => {
    const unmeasured = [
      { view: 0, content: 0, text: 0 },
      { view: 400, content: 0, text: 0 },
      { view: 400, content: 400, text: 0 },
    ];
    for (const heights of unmeasured) {
      for (const ring of Object.values(CLASSIC_RING)) {
        expect(classicRingFor({ ...heights, ring }, 1)).toBe(ring);
      }
    }
  });
});

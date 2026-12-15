import { HidePillZone } from "@/enums/quranReader";
import { HIDE_PILL, hidePillFoot, hidePillPlace, hideStripHeight } from "@/utils/hidePill";

const EDGE = 8;
const TARGET = 44;

// Window points. Phones keep a 32 pt page-number band under the page box, so
// a phone's last line ends about 41 pt over the inset whatever its height.
const ROWS = [
  {
    name: "iPhone 16 Pro, p. 305",
    room: { inkBottom: 799, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
    want: { zone: HidePillZone.BAND, top: 804, drawn: 36, touchTop: 804, touchHeight: 44 },
  },
  {
    // Under 44 pt: 4 pt of paper above the box, the screen's edge under it.
    name: "iPhone SE, no home bar",
    room: { inkBottom: 626, insetTop: 659, insetHeight: 8, foot: 8, scrolls: false },
    want: { zone: HidePillZone.BAND, top: 630, drawn: 29, touchTop: 626, touchHeight: 41 },
  },
  {
    name: "phone in landscape",
    room: { inkBottom: 340, insetTop: 381, insetHeight: 21, foot: 13, scrolls: false },
    want: { zone: HidePillZone.BAND, top: 345, drawn: 36, touchTop: 345, touchHeight: 44 },
  },
  {
    name: "tablet spread",
    room: { inkBottom: 773, insetTop: 814, insetHeight: 20, foot: 13, scrolls: false },
    want: { zone: HidePillZone.BAND, top: 778, drawn: 36, touchTop: 778, touchHeight: 44 },
  },
  {
    name: "an opening page, ink high on the screen",
    room: { inkBottom: 500, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
    want: { zone: HidePillZone.BAND, top: 804, drawn: 36, touchTop: 804, touchHeight: 44 },
  },
  {
    name: "a band of 32, the least height and its gap",
    room: { inkBottom: 808, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
    want: { zone: HidePillZone.BAND, top: 812, drawn: 28, touchTop: 812, touchHeight: 44 },
  },
  {
    name: "a band of 30, too small for its gap",
    room: { inkBottom: 810, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
    want: { zone: HidePillZone.INSET, top: 833, drawn: 28, touchTop: 830, touchHeight: 44 },
  },
  {
    name: "a band of 28",
    room: { inkBottom: 812, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
    want: { zone: HidePillZone.INSET, top: 833, drawn: 28, touchTop: 830, touchHeight: 44 },
  },
  {
    // Ink low on the screen: the pill keeps off it, over part of the indicator.
    name: "a band of 5",
    room: { inkBottom: 835, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
    want: { zone: HidePillZone.INSET, top: 835, drawn: 28, touchTop: 835, touchHeight: 39 },
  },
  {
    name: "a tall gesture inset, page not measured yet",
    room: { inkBottom: null, insetTop: 852, insetHeight: 48, foot: 13, scrolls: false },
    want: { zone: HidePillZone.INSET, top: 859, drawn: 28, touchTop: 859, touchHeight: 41 },
  },
  {
    name: "iPad mini spread at the larger size, scrolling",
    room: { inkBottom: 900, insetTop: 724, insetHeight: 20, foot: 13, scrolls: true },
    want: { zone: HidePillZone.STRIP, top: 695, drawn: 36, touchTop: 695, touchHeight: 44 },
  },
  {
    name: "iPhone at the larger size, scrolling",
    room: { inkBottom: null, insetTop: 840, insetHeight: 34, foot: 13, scrolls: true },
    want: { zone: HidePillZone.STRIP, top: 825, drawn: 36, touchTop: 825, touchHeight: 44 },
  },
] as const;

// No room for the pill without covering text it cannot see, or no room at all.
const HIDDEN = [
  {
    name: "iPhone, page not measured yet",
    room: { inkBottom: null, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
  },
  {
    name: "iPhone SE, page not measured yet",
    room: { inkBottom: null, insetTop: 659, insetHeight: 8, foot: 8, scrolls: false },
  },
  {
    name: "a frame of height 0",
    room: { inkBottom: null, insetTop: -8, insetHeight: 8, foot: 8, scrolls: false },
  },
  {
    name: "a frame of height 0, scrolling",
    room: { inkBottom: null, insetTop: -8, insetHeight: 8, foot: 8, scrolls: true },
  },
  {
    // Ink lower than the least pill's top: any place would cover it.
    name: "ink inside the inset, 4 pt above the frame's foot",
    room: { inkBottom: 870, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false },
  },
] as const;

describe("hidePillPlace", () => {
  it.each(ROWS)("places the row on $name", ({ room, want }) => {
    expect(hidePillPlace(room, TARGET)).toEqual(want);
  });

  it.each(HIDDEN)("shows no row on $name", ({ room }) => {
    expect(hidePillPlace(room, TARGET)).toBeNull();
  });

  it.each(ROWS)("keeps off the ink and inside the screen on $name", ({ room }) => {
    const place = hidePillPlace(room, TARGET)!;
    const frame = room.insetTop + room.insetHeight;
    const ink = room.scrolls ? null : room.inkBottom;
    const gap = place.zone === HidePillZone.BAND ? HIDE_PILL.GAP : 0;
    if (ink !== null) expect(place.top).toBeGreaterThanOrEqual(ink + gap);
    if (ink !== null) expect(place.touchTop).toBeGreaterThanOrEqual(ink);
    expect(place.touchTop).toBeGreaterThanOrEqual(0);
    expect(place.touchTop + place.touchHeight).toBeLessThanOrEqual(frame);
    expect(place.top + place.drawn).toBeLessThanOrEqual(frame);
    expect(place.drawn).toBeGreaterThanOrEqual(HIDE_PILL.MIN_HEIGHT);
    expect(place.drawn).toBeLessThanOrEqual(HIDE_PILL.HEIGHT);
  });

  it("never draws the row over ink, wherever the last line ends", () => {
    const frame = 874;
    for (let inkBottom = 700; inkBottom <= frame; inkBottom++) {
      const room = { inkBottom, insetTop: 840, insetHeight: 34, foot: 13, scrolls: false };
      const place = hidePillPlace(room, TARGET);
      if (place) expect([inkBottom, place.top >= inkBottom]).toEqual([inkBottom, true]);
    }
  });

  it.each(ROWS.filter(({ room }) => room.inkBottom === null || room.scrolls))(
    "keeps the drawn pill above the home indicator on $name",
    ({ room }) => {
      const place = hidePillPlace(room, TARGET)!;
      expect(place.top + place.drawn).toBeLessThanOrEqual(
        room.insetTop + room.insetHeight - room.foot
      );
    }
  );
});

describe("hidePillFoot", () => {
  it.each([
    ["iPhone with a home indicator", 34, 13],
    ["iPad with a home indicator", 20, 13],
    ["Android gesture bar", 16, 13],
    ["a thin inset", 10, 10],
    ["iPhone SE, no inset", 0, EDGE],
  ])("keeps %s clear: inset %i gives %i", (_, inset, foot) => {
    expect(hidePillFoot(inset, EDGE)).toBe(foot);
  });
});

describe("hideStripHeight", () => {
  it("holds the pill, its gap above and the foot under it", () => {
    expect(hideStripHeight(13)).toBe(53);
  });

  it("ends the scroll where the strip's pill begins less its gap", () => {
    const room = ROWS[10].room;
    const frame = room.insetTop + room.insetHeight;
    const place = hidePillPlace(room, TARGET)!;
    expect(frame - hideStripHeight(room.foot)).toBe(place.top - HIDE_PILL.GAP);
  });
});

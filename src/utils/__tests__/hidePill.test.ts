import { HIDE_PILL, HidePillZone, hidePillPlace } from "@/utils/hidePill";

// Window points. Phones keep a 32 pt page-number band under the page box, so
// a phone's last line ends about 41 pt over the inset whatever its height.
const ROWS = [
  {
    name: "iPhone 16 Pro, p. 305",
    room: { inkBottom: 799, insetTop: 840, insetHeight: 34 },
    want: { zone: HidePillZone.BAND, top: 804, drawn: 36 },
  },
  {
    name: "iPhone SE, no home bar",
    room: { inkBottom: 626, insetTop: 659, insetHeight: 8 },
    want: { zone: HidePillZone.BAND, top: 630, drawn: 29 },
  },
  {
    name: "phone in landscape",
    room: { inkBottom: 340, insetTop: 381, insetHeight: 21 },
    want: { zone: HidePillZone.BAND, top: 345, drawn: 36 },
  },
  {
    name: "tablet spread",
    room: { inkBottom: 773, insetTop: 814, insetHeight: 20 },
    want: { zone: HidePillZone.BAND, top: 778, drawn: 36 },
  },
  {
    name: "an opening page, ink high on the screen",
    room: { inkBottom: 500, insetTop: 840, insetHeight: 34 },
    want: { zone: HidePillZone.BAND, top: 804, drawn: 36 },
  },
  {
    name: "a band too small for the gap",
    room: { inkBottom: 810, insetTop: 840, insetHeight: 34 },
    want: { zone: HidePillZone.BAND, top: 812, drawn: 28 },
  },
  {
    name: "a band under the least height",
    room: { inkBottom: 820, insetTop: 840, insetHeight: 34 },
    want: { zone: HidePillZone.INSET, top: 840, drawn: 28 },
  },
  {
    name: "a page not measured yet",
    room: { inkBottom: null, insetTop: 840, insetHeight: 34 },
    want: { zone: HidePillZone.INSET, top: 840, drawn: 28 },
  },
] as const;

describe("hidePillPlace", () => {
  it.each(ROWS)("places the row on $name", ({ room, want }) => {
    expect(hidePillPlace(room)).toEqual(want);
  });

  it.each(ROWS)("never reaches above the last line's ink on $name", ({ room }) => {
    const { top, drawn } = hidePillPlace(room);
    const band = room.inkBottom === null ? 0 : room.insetTop - room.inkBottom;
    const gap = band >= HIDE_PILL.MIN_HEIGHT + HIDE_PILL.GAP ? HIDE_PILL.GAP : 0;
    expect(top).toBeGreaterThanOrEqual((room.inkBottom ?? 0) + gap);
    expect(drawn).toBeGreaterThanOrEqual(HIDE_PILL.MIN_HEIGHT);
    expect(drawn).toBeLessThanOrEqual(HIDE_PILL.HEIGHT);
  });
});

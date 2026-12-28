import { swipePages, swipeValue } from "@/utils/engineSwipe";
import { SWIPE_ROWS } from "@/test-helpers/swipeRows";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

describe("swipePages", () => {
  it.each(SWIPE_ROWS)("reads %s as the engine's iOS view does", (_drag, drag, pages) => {
    expect(swipePages(drag)).toBe(pages);
  });

  it("puts the page back when the finger flicks back the way it came", () => {
    expect(swipePages({ dx: 120, dy: 0, vx: -900 })).toBe(0);
    expect(swipePages({ dx: -120, dy: 0, vx: 900 })).toBe(0);
  });
});

describe("swipeValue", () => {
  const GIVEN = { SWIPE_DISTANCE: 40 };

  it("reads a value the engine gives", () => {
    expect(swipeValue(GIVEN, "SWIPE_DISTANCE", true)).toBe(40);
  });

  it.each([
    ["missing", {}],
    ["zero", { SWIPE_DISTANCE: 0 }],
    ["not a number", { SWIPE_DISTANCE: Number.NaN }],
  ])("throws on a %s value in a dev build", (_case, defaults) => {
    expect(() => swipeValue(defaults, "SWIPE_DISTANCE", true)).toThrow("DEFAULTS.SWIPE_DISTANCE");
  });

  it("takes the stated value for a missing one in a release build", () => {
    expect(swipeValue({}, "SWIPE_DISTANCE", false)).toBe(40);
    expect(swipeValue({}, "SWIPE_AXIS_RATIO", false)).toBe(1.5);
    expect(swipeValue({}, "SWIPE_VELOCITY", false)).toBe(500);
  });
});

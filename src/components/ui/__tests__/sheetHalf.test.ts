import {
  DIALOG_HALF,
  halfMargins,
  halfRooms,
  usableHalf,
} from "@/components/ui/actionsheet/presentation";
// Loads the Tamagui config, which the margins read their gutter from.
import "@/test-helpers/theme";
import { paneReach } from "@/utils/paneLayout";

const WIDTH = 701;
const NONE = { left: 0, right: 0 };
const { LEFT, RIGHT } = DIALOG_HALF;

const widthIn = (line: number, asked: typeof LEFT | typeof RIGHT) => {
  const rooms = halfRooms(WIDTH, line, paneReach(0));
  const half = usableHalf(rooms, NONE, asked);
  if (!half) return null;
  const { marginStart, marginEnd } = halfMargins(WIDTH, rooms, NONE, half, false);
  return { half, width: WIDTH - marginStart - marginEnd };
};

describe("the half a sheet stands in beside a fold", () => {
  it.each([LEFT, RIGHT])("keeps the %s half when it has room", (asked) => {
    expect(widthIn(WIDTH / 2, asked)).toEqual({ half: asked, width: expect.any(Number) });
    expect(widthIn(WIDTH / 2, asked)?.width).toBeGreaterThan(0);
  });

  it.each([
    ["a fold at the left edge", 10, LEFT, RIGHT],
    ["a fold at the right edge", WIDTH - 10, RIGHT, LEFT],
  ])("moves to the other half with %s", (_name, line, asked, other) => {
    const placed = widthIn(line, asked);

    expect(placed?.half).toBe(other);
    expect(placed?.width).toBeGreaterThan(0);
  });

  it("has no half when the insets take both sides", () => {
    const rooms = halfRooms(WIDTH, WIDTH / 2, paneReach(0));

    expect(usableHalf(rooms, { left: WIDTH, right: WIDTH }, LEFT)).toBeNull();
  });
});

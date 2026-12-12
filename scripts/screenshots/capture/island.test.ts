import { describe, expect, test } from "bun:test";
import { DEVICES } from "../devices.ts";
import {
  ISLAND_DRAWN,
  RETAKE_MAX_TRIES,
  RETAKE_WAIT_MS,
  captureWithoutIsland,
  islandDrawn,
  pngPixel,
  type Island,
} from "./island.ts";
import { completePng, rgbaPng, type Rgb } from "./png-fixture.ts";

const ISLAND: Island = { x: 20, y: 5, halfWidth: 6 };
const SKY: Rgb = [170, 210, 240];
const NAVY: Rgb = [4, 21, 43];
const BLACK: Rgb = [0, 0, 0];

// A 40×20 screen of `background` with a black capsule over ISLAND when drawn.
const screen = (background: Rgb, capsule: boolean) =>
  rgbaPng(40, 20, (x, y) => {
    const inCapsule = Math.abs(x - ISLAND.x) <= ISLAND.halfWidth && Math.abs(y - ISLAND.y) <= 2;
    return capsule && inCapsule ? BLACK : background;
  });

describe("pngPixel", () => {
  test("reads a pixel through every row filter", () => {
    const png = rgbaPng(9, 7, (x, y) => [x * 20, y * 30, (x + y) * 10]);
    for (let y = 0; y < 7; y += 1) {
      expect(pngPixel(png, 8, y)).toEqual([160, y * 30, (8 + y) * 10]);
    }
  });

  test("reads a greyscale PNG", () => {
    expect(pngPixel(completePng(4, 3), 2, 1)).toEqual([0x80, 0x80, 0x80]);
  });

  test("refuses a pixel outside the image", () => {
    expect(() => pngPixel(completePng(4, 3), 4, 0)).toThrow("outside");
  });
});

describe("islandDrawn", () => {
  test("finds a capsule on a light screen", () => {
    expect(islandDrawn(screen(SKY, true), ISLAND)).toBe(true);
  });

  test("passes a light screen with no capsule", () => {
    expect(islandDrawn(screen(SKY, false), ISLAND)).toBe(false);
  });

  test("finds a capsule on a dark-theme screen", () => {
    expect(islandDrawn(screen(NAVY, true), ISLAND)).toBe(true);
  });

  test("passes a dark-theme screen with no capsule", () => {
    expect(islandDrawn(screen(NAVY, false), ISLAND)).toBe(false);
  });

  test("passes a screen whose top is truly black", () => {
    expect(islandDrawn(screen(BLACK, true), ISLAND)).toBe(false);
  });
});

describe("the device table", () => {
  test("places an island only on the 6.9-inch iPhone", () => {
    const withIsland = DEVICES.filter((device) => "island" in device).map((device) => device.id);
    expect(withIsland).toEqual(["iphone-6.9"]);
  });
});

// A fake host: each capture shows the next answer; sleep moves the clock.
const host = (answers: readonly boolean[], deadlineMs: number) => {
  let clock = 0;
  let shots = 0;
  const slept: number[] = [];
  return {
    get shots() {
      return shots;
    },
    slept,
    opts: (island: Island | undefined) => ({
      label: "reliable-alarms/en/light",
      island,
      deadline: deadlineMs,
      now: () => clock,
      sleep: async (ms: number) => {
        slept.push(ms);
        clock += ms;
      },
      capture: async () => {
        shots += 1;
      },
      drawn: () => answers[Math.min(shots, answers.length) - 1],
    }),
  };
};

describe("captureWithoutIsland", () => {
  test("retakes once when the capsule is gone on the second try", async () => {
    const fake = host([true, false], 10_000);
    expect(await captureWithoutIsland(fake.opts(ISLAND))).toBe(2);
    expect(fake.shots).toBe(2);
    expect(fake.slept).toEqual([RETAKE_WAIT_MS]);
  });

  test("fails naming the shot when every try shows the capsule", async () => {
    const fake = host([true], 10_000);
    const run = captureWithoutIsland(fake.opts(ISLAND));
    await expect(run).rejects.toThrow(`reliable-alarms/en/light: ${ISLAND_DRAWN}`);
    expect(fake.shots).toBe(RETAKE_MAX_TRIES);
  });

  test("stops at the deadline before the try count", async () => {
    const fake = host([true], RETAKE_WAIT_MS + 1);
    await expect(captureWithoutIsland(fake.opts(ISLAND))).rejects.toThrow(ISLAND_DRAWN);
    expect(fake.shots).toBe(2);
  });

  test("captures once and reads nothing on a device with no island", async () => {
    const fake = host([true], 10_000);
    const opts = fake.opts(undefined);
    const drawn = () => {
      throw new Error("read on a device with no island");
    };
    expect(await captureWithoutIsland({ ...opts, drawn })).toBe(1);
    expect(fake.shots).toBe(1);
  });
});

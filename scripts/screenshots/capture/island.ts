import { inflateSync } from "node:zlib";

// Where a device's Dynamic Island sits in its raw capture, in pixels.
export type Island = Readonly<{ x: number; y: number; halfWidth: number }>;

// How far outside the capsule's edge the background is sampled.
const EDGE_GAP_PX = 8;
// A channel at or below this reads as black; SpringBoard draws pure #000.
const BLACK_MAX = 4;

export const RETAKE_MAX_TRIES = 3;
export const RETAKE_WAIT_MS = 500;
export const ISLAND_DRAWN = "island drawn in the capture";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// Bytes per pixel for each 8-bit colour type: greyscale, RGB, RGBA.
const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 6: 4 };

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
};

// Undoes one row's PNG filter in place, given the row above.
const unfilter = (type: number, row: Uint8Array, prev: Uint8Array, bpp: number): void => {
  for (let i = 0; i < row.length; i += 1) {
    const a = i >= bpp ? row[i - bpp] : 0;
    const b = prev[i];
    const c = i >= bpp ? prev[i - bpp] : 0;
    const predictors = [0, a, b, (a + b) >> 1, paeth(a, b, c)];
    if (predictors[type] === undefined) throw new Error(`PNG row filter ${type} is unknown`);
    row[i] = (row[i] + predictors[type]) & 0xff;
  }
};

// One pixel's RGB from an 8-bit, non-interlaced greyscale, RGB or RGBA PNG.
export const pngPixel = (png: Buffer, x: number, y: number): [number, number, number] => {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  const idat: Buffer[] = [];
  let width = 0;
  let height = 0;
  let bpp = 0;
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bpp = CHANNELS[data[9]] ?? 0;
      if (data[8] !== 8 || bpp === 0 || data[12] !== 0) {
        throw new Error("PNG is not 8-bit, non-interlaced greyscale, RGB or RGBA");
      }
    }
    if (type === "IDAT") idat.push(data);
    at += 12 + length;
  }
  if (x < 0 || y < 0 || x >= width || y >= height) {
    throw new Error(`pixel ${x},${y} is outside the ${width}×${height} PNG`);
  }
  const pixels = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  let prev = new Uint8Array(stride);
  let row = prev;
  for (let r = 0; r <= y; r += 1) {
    const start = r * (stride + 1);
    row = Uint8Array.from(pixels.subarray(start + 1, start + 1 + stride));
    unfilter(pixels[start], row, prev, bpp);
    prev = row;
  }
  const at = x * bpp;
  if (bpp === 1) return [row[at], row[at], row[at]];
  return [row[at], row[at + 1], row[at + 2]];
};

const isBlack = (rgb: readonly number[]) => rgb.every((channel) => channel <= BLACK_MAX);

// A capsule is black at the centre with background past both edges, so an
// all-black top is not one.
export const islandDrawn = (png: Buffer, island: Island): boolean => {
  const reach = island.halfWidth + EDGE_GAP_PX;
  const at = (x: number) => isBlack(pngPixel(png, x, island.y));
  return at(island.x) && !at(island.x - reach) && !at(island.x + reach);
};

export type RetakeOptions = Readonly<{
  label: string;
  // The device's island; a device without one is captured once, unread.
  island?: Island;
  deadline: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  capture: () => Promise<void>;
  // Whether the last capture shows this island.
  drawn: (island: Island) => boolean;
}>;

// Captures until the island is not drawn, within the tries and the deadline;
// resolves with the number of captures.
export const captureWithoutIsland = async (opts: RetakeOptions): Promise<number> => {
  for (let tries = 1; ; tries += 1) {
    await opts.capture();
    if (opts.island === undefined || !opts.drawn(opts.island)) return tries;
    const late = opts.now() + RETAKE_WAIT_MS > opts.deadline;
    if (tries >= RETAKE_MAX_TRIES || late) {
      throw new Error(`${opts.label}: ${ISLAND_DRAWN} after ${tries} tries`);
    }
    await opts.sleep(RETAKE_WAIT_MS);
  }
};

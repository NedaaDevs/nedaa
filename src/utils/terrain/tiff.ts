// Reads tiled, LZW, little-endian GeoTIFFs, classic or BigTIFF.
// Build-only: enough for the climate and landform rasters, read tile by tile.

/** Random access to a file's bytes. */
export type ByteSource = { read: (offset: number, length: number) => Uint8Array };

const TAG = {
  WIDTH: 256,
  HEIGHT: 257,
  BITS_PER_SAMPLE: 258,
  COMPRESSION: 259,
  SAMPLES_PER_PIXEL: 277,
  PREDICTOR: 317,
  TILE_WIDTH: 322,
  TILE_LENGTH: 323,
  TILE_OFFSETS: 324,
  TILE_BYTE_COUNTS: 325,
  PIXEL_SCALE: 33550,
  TIEPOINT: 33922,
  GDAL_NODATA: 42113,
} as const;

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 11: 4, 12: 8, 16: 8 };
const COMPRESSION_LZW = 5;

const LZW_CLEAR = 256;
const LZW_END = 257;
const LZW_MAX_CODES = 4096;

/** One TIFF LZW tile: MSB-first codes, 9 to 12 bits, early change. */
export const lzwDecode = (input: Uint8Array, expectedLength = 0): Uint8Array => {
  const prefix = new Int32Array(LZW_MAX_CODES);
  const suffix = new Uint8Array(LZW_MAX_CODES);
  const length = new Int32Array(LZW_MAX_CODES);
  for (let i = 0; i < 256; i++) {
    prefix[i] = -1;
    suffix[i] = i;
    length[i] = 1;
  }

  let out = new Uint8Array(Math.max(expectedLength, input.length * 3));
  let written = 0;
  const reserve = (n: number) => {
    if (written + n <= out.length) return;
    const grown = new Uint8Array(Math.max(out.length * 2, written + n));
    grown.set(out.subarray(0, written));
    out = grown;
  };
  const emit = (code: number) => {
    const n = length[code];
    reserve(n);
    for (let i = n - 1, c = code; i >= 0; i--, c = prefix[c]) out[written + i] = suffix[c];
    written += n;
  };
  const firstByte = (code: number) => {
    let c = code;
    while (prefix[c] !== -1) c = prefix[c];
    return suffix[c];
  };

  let bitPos = 0;
  const totalBits = input.length * 8;
  let width = 9;
  const readCode = (): number => {
    if (bitPos + width > totalBits) return LZW_END;
    let code = 0;
    for (let i = 0; i < width; i++, bitPos++) {
      code = (code << 1) | ((input[bitPos >> 3] >> (7 - (bitPos & 7))) & 1);
    }
    return code;
  };

  let next = 258;
  let previous = -1;
  for (;;) {
    const code = readCode();
    if (code === LZW_END) break;
    if (code === LZW_CLEAR) {
      next = 258;
      width = 9;
      previous = -1;
      continue;
    }
    if (previous === -1) {
      emit(code);
      previous = code;
      continue;
    }
    const known = code < next;
    const head = known ? firstByte(code) : firstByte(previous);
    if (next < LZW_MAX_CODES) {
      prefix[next] = previous;
      suffix[next] = head;
      length[next] = length[previous] + 1;
      next += 1;
    }
    emit(code);
    previous = code;
    // Early change: the width grows one code before the table fills.
    if (next + 1 >= 1 << width && width < 12) width += 1;
  }

  return out.subarray(0, written);
};

type Entry = { type: number; count: number; valueOffset: number; inline: Uint8Array };

const readUint = (view: DataView, offset: number, size: number): number => {
  if (size === 1) return view.getUint8(offset);
  if (size === 2) return view.getUint16(offset, true);
  if (size === 4) return view.getUint32(offset, true);
  return Number(view.getBigUint64(offset, true));
};

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

export type GeoRaster = {
  width: number;
  height: number;
  /** A cell's value; null off the grid or where the file has no data. */
  cell: (row: number, col: number) => number | null;
  /** The cell under a coordinate, which may lie outside the grid. */
  rowCol: (lat: number, lng: number) => { row: number; col: number };
  at: (lat: number, lng: number) => number | null;
};

/** Opens a GeoTIFF; tiles are read when a cell in them is first asked for. */
export const openGeoRaster = (source: ByteSource, maxCachedTiles = 512): GeoRaster => {
  const header = viewOf(source.read(0, 16));
  if (header.getUint16(0, false) !== 0x4949) throw new Error("TIFF: only little-endian files");
  const version = header.getUint16(2, true);
  const big = version === 43;
  if (!big && version !== 42) throw new Error(`TIFF: unknown version ${version}`);

  const ifdOffset = big ? Number(header.getBigUint64(8, true)) : header.getUint32(4, true);
  const countSize = big ? 8 : 2;
  const entrySize = big ? 20 : 12;
  const inlineSize = big ? 8 : 4;

  const entryCount = readUint(viewOf(source.read(ifdOffset, countSize)), 0, countSize);
  const table = viewOf(source.read(ifdOffset + countSize, entryCount * entrySize));
  const entries = new Map<number, Entry>();
  for (let i = 0; i < entryCount; i++) {
    const at = i * entrySize;
    const tag = table.getUint16(at, true);
    const type = table.getUint16(at + 2, true);
    const count = readUint(table, at + 4, big ? 8 : 4);
    const valueAt = at + (big ? 12 : 8);
    entries.set(tag, {
      type,
      count,
      valueOffset: readUint(table, valueAt, inlineSize),
      inline: new Uint8Array(table.buffer, table.byteOffset + valueAt, inlineSize),
    });
  }

  const bytesOf = (tag: number): Uint8Array | null => {
    const entry = entries.get(tag);
    if (!entry) return null;
    const size = (TYPE_SIZE[entry.type] ?? 1) * entry.count;
    return size <= inlineSize ? entry.inline : source.read(entry.valueOffset, size);
  };
  const numbersOf = (tag: number): number[] => {
    const entry = entries.get(tag);
    const bytes = bytesOf(tag);
    if (!entry || !bytes) return [];
    const view = viewOf(bytes);
    const size = TYPE_SIZE[entry.type] ?? 1;
    return Array.from({ length: entry.count }, (_, i) => {
      if (entry.type === 12) return view.getFloat64(i * 8, true);
      if (entry.type === 11) return view.getFloat32(i * 4, true);
      return readUint(view, i * size, size);
    });
  };
  const numberOf = (tag: number): number | null => numbersOf(tag)[0] ?? null;

  const width = numberOf(TAG.WIDTH)!;
  const height = numberOf(TAG.HEIGHT)!;
  const bits = numberOf(TAG.BITS_PER_SAMPLE) ?? 1;
  const tileWidth = numberOf(TAG.TILE_WIDTH);
  const tileLength = numberOf(TAG.TILE_LENGTH);
  if (numberOf(TAG.COMPRESSION) !== COMPRESSION_LZW) throw new Error("TIFF: only LZW");
  if ((numberOf(TAG.PREDICTOR) ?? 1) !== 1) throw new Error("TIFF: no predictor support");
  if ((numberOf(TAG.SAMPLES_PER_PIXEL) ?? 1) !== 1) throw new Error("TIFF: one band only");
  if (bits !== 8 && bits !== 16) throw new Error(`TIFF: ${bits}-bit samples`);
  if (!tileWidth || !tileLength) throw new Error("TIFF: only tiled files");

  const offsets = numbersOf(TAG.TILE_OFFSETS);
  const byteCounts = numbersOf(TAG.TILE_BYTE_COUNTS);
  const tilesAcross = Math.ceil(width / tileWidth);
  const [scaleX, scaleY] = numbersOf(TAG.PIXEL_SCALE);
  const tiepoint = numbersOf(TAG.TIEPOINT);
  const originX = tiepoint[3];
  const originY = tiepoint[4];
  const nodataText = bytesOf(TAG.GDAL_NODATA);
  const nodata = nodataText
    ? Number(new TextDecoder().decode(nodataText).replace(/\0/g, "").trim())
    : null;

  const cache = new Map<number, Uint8Array | Uint16Array>();
  const tile = (index: number): Uint8Array | Uint16Array => {
    const cached = cache.get(index);
    if (cached) return cached;
    const cellCount = tileWidth * tileLength;
    const raw = lzwDecode(source.read(offsets[index], byteCounts[index]), cellCount * (bits / 8));
    const copy = raw.slice(0, cellCount * (bits / 8));
    const cells = bits === 8 ? copy : new Uint16Array(copy.buffer, 0, cellCount);
    if (cache.size >= maxCachedTiles) cache.delete(cache.keys().next().value!);
    cache.set(index, cells);
    return cells;
  };

  const cell = (row: number, col: number): number | null => {
    if (row < 0 || row >= height || col < 0 || col >= width) return null;
    const index = Math.floor(row / tileLength) * tilesAcross + Math.floor(col / tileWidth);
    const value = tile(index)[(row % tileLength) * tileWidth + (col % tileWidth)];
    return value === nodata ? null : value;
  };
  const rowCol = (lat: number, lng: number) => ({
    row: Math.floor((originY - lat) / scaleY),
    col: Math.floor((lng - originX) / scaleX),
  });
  const at = (lat: number, lng: number) => {
    const { row, col } = rowCol(lat, lng);
    return cell(row, col);
  };

  return { width, height, cell, rowCol, at };
};

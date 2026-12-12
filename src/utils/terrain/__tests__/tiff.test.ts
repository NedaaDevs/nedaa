import { lzwDecode, openGeoRaster, type ByteSource } from "@/utils/terrain/tiff";
import {
  BIG_U16_BASE64,
  CLASSIC_U8_BASE64,
  LZW_CLEARED_BASE64,
  LZW_FULL_TABLE_BASE64,
  LZW_STREAM_BASE64,
  NODATA_U16_BASE64,
} from "@/utils/terrain/__fixtures__/tiff";

const bytesOf = (base64: string) => new Uint8Array(Buffer.from(base64, "base64"));

const sourceOf = (bytes: Uint8Array): ByteSource & { reads: number } => {
  const source = {
    reads: 0,
    read: (offset: number, length: number) => {
      source.reads += 1;
      return bytes.subarray(offset, offset + length);
    },
  };
  return source;
};

// The fixtures: a 40 × 20 grid, tiled 16 × 16, from 10°E 50°N in 0.5° cells.
const valueAt = (row: number, col: number) => (row * 40 + col) % 251;

describe("lzwDecode", () => {
  it("decodes a TIFF LZW stream across every code width", () => {
    const expected = Uint8Array.from({ length: 3000 }, (_, i) => (i * 7 + (i >> 3)) & 0xff);
    expect(lzwDecode(bytesOf(LZW_STREAM_BASE64))).toEqual(expected);
  });

  // Sixteen symbols from a fixed generator, enough codes to fill the table.
  const fillsTable = () => {
    let x = 12345;
    return Uint8Array.from({ length: 12_000 }, () => {
      // Math.imul keeps the low bits a plain product would round away.
      x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff;
      return (x >> 16) & 15;
    });
  };

  it("starts a new table at a clear code once the table is full", () => {
    expect(lzwDecode(bytesOf(LZW_CLEARED_BASE64))).toEqual(fillsTable());
  });

  it("reads on with a full table when no clear code comes", () => {
    expect(lzwDecode(bytesOf(LZW_FULL_TABLE_BASE64))).toEqual(fillsTable());
  });
});

describe("openGeoRaster", () => {
  it("reads a classic tiled 8-bit file", () => {
    const raster = openGeoRaster(sourceOf(bytesOf(CLASSIC_U8_BASE64)));
    expect([raster.width, raster.height]).toEqual([40, 20]);
    expect(raster.cell(0, 0)).toBe(valueAt(0, 0));
    expect(raster.cell(17, 33)).toBe(valueAt(17, 33));
    expect(raster.cell(19, 39)).toBe(valueAt(19, 39));
  });

  it("reads a BigTIFF 16-bit file", () => {
    const raster = openGeoRaster(sourceOf(bytesOf(BIG_U16_BASE64)));
    expect(raster.cell(5, 20)).toBe(valueAt(5, 20) * 3 + 1000);
    expect(raster.cell(19, 39)).toBe(valueAt(19, 39) * 3 + 1000);
  });

  it("finds the cell under a coordinate", () => {
    const raster = openGeoRaster(sourceOf(bytesOf(CLASSIC_U8_BASE64)));
    expect(raster.rowCol(49.9, 10.1)).toEqual({ row: 0, col: 0 });
    expect(raster.at(45.2, 26.7)).toBe(valueAt(9, 33));
  });

  it("answers null outside the grid", () => {
    const raster = openGeoRaster(sourceOf(bytesOf(CLASSIC_U8_BASE64)));
    expect(raster.cell(-1, 0)).toBeNull();
    expect(raster.cell(20, 0)).toBeNull();
    expect(raster.at(60, 12)).toBeNull();
  });

  it("answers null where a cell holds the file's nodata value", () => {
    const raster = openGeoRaster(sourceOf(bytesOf(NODATA_U16_BASE64)));
    expect(raster.cell(0, 0)).toBeNull();
    expect(raster.cell(0, 3)).toBeNull();
    expect(raster.cell(0, 4)).toBe(4);
    expect(raster.cell(15, 15)).toBe(1515);
  });

  it("decodes each tile once", () => {
    const source = sourceOf(bytesOf(CLASSIC_U8_BASE64));
    const raster = openGeoRaster(source);
    const before = source.reads;
    raster.cell(1, 1);
    raster.cell(2, 3);
    raster.cell(15, 15);
    expect(source.reads - before).toBe(1);
  });

  it("refuses a file it cannot read", () => {
    expect(() => openGeoRaster(sourceOf(new Uint8Array([0x4d, 0x4d, 0, 42, 0, 0, 0, 8])))).toThrow(
      /little-endian/
    );
  });
});

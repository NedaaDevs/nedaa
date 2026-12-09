import { buildCoastIndex, coastDistanceKm } from "@/utils/terrain/coast";
import { parseDbf } from "@/utils/terrain/dbf";
import { commonestNear } from "@/utils/terrain/sample";

describe("commonestNear", () => {
  const grid = (rows: (number | null)[][]) => (row: number, col: number) =>
    rows[row]?.[col] ?? null;

  it("takes the value under the point when there is one", () => {
    expect(
      commonestNear(
        grid([
          [3, 4],
          [4, 4],
        ]),
        0,
        0,
        1
      )
    ).toBe(3);
  });

  it("takes the commonest value around an empty cell", () => {
    const sea = grid([
      [null, 7, 7],
      [null, null, 5],
      [null, 5, 5],
    ]);
    expect(commonestNear(sea, 1, 1, 1)).toBe(5);
  });

  it("looks no further than the radius", () => {
    const far = grid([
      [null, null, 9],
      [null, null, null],
      [null, null, null],
    ]);
    expect(commonestNear(far, 0, 0, 1)).toBeNull();
  });

  it("wraps columns across the date line when given a width", () => {
    const edge = grid([[null, null, null, 6]]);
    expect(commonestNear(edge, 0, 0, 1, 4)).toBe(6);
  });
});

describe("parseDbf", () => {
  const dbf = (): Uint8Array => {
    const fields = [
      { name: "Value", type: "N", size: 5 },
      { name: "LF_ClassNa", type: "C", size: 10 },
    ];
    const headerSize = 32 + fields.length * 32 + 1;
    const recordSize = 1 + fields.reduce((sum, f) => sum + f.size, 0);
    const rows = [
      ["    1", "Mountains "],
      ["   12", "Plains    "],
    ];
    const bytes = new Uint8Array(headerSize + rows.length * recordSize + 1);
    const view = new DataView(bytes.buffer);
    bytes[0] = 3;
    view.setUint32(4, rows.length, true);
    view.setUint16(8, headerSize, true);
    view.setUint16(10, recordSize, true);
    fields.forEach((f, i) => {
      const at = 32 + i * 32;
      bytes.set(new TextEncoder().encode(f.name), at);
      bytes[at + 11] = f.type.charCodeAt(0);
      bytes[at + 16] = f.size;
    });
    bytes[headerSize - 1] = 0x0d;
    rows.forEach((row, r) => {
      const at = headerSize + r * recordSize;
      bytes[at] = 0x20;
      bytes.set(new TextEncoder().encode(row.join("")), at + 1);
    });
    return bytes;
  };

  it("reads each record's fields, trimmed", () => {
    expect(parseDbf(dbf())).toEqual([
      { Value: "1", LF_ClassNa: "Mountains" },
      { Value: "12", LF_ClassNa: "Plains" },
    ]);
  });
});

describe("coastDistanceKm", () => {
  // A straight shore along the equator, from 0°E to 1°E.
  const index = buildCoastIndex({
    type: "FeatureCollection",
    features: [
      {
        geometry: {
          type: "LineString",
          coordinates: [
            [0, 0],
            [1, 0],
          ],
        },
      },
    ],
  });

  it("measures to the nearest point of a segment, not only its ends", () => {
    // 0.1° of latitude is 11.1 km.
    expect(coastDistanceKm(index, 0.1, 0.5, 60)).toBeCloseTo(11.12, 1);
  });

  it("measures to an end when the point lies past it", () => {
    expect(coastDistanceKm(index, 0, 1.1, 60)).toBeCloseTo(11.12, 1);
  });

  it("answers null when no shore lies within the cap", () => {
    expect(coastDistanceKm(index, 2, 0.5, 60)).toBeNull();
  });

  it("reads multi-line features", () => {
    const multi = buildCoastIndex({
      type: "FeatureCollection",
      features: [
        {
          geometry: {
            type: "MultiLineString",
            coordinates: [
              [
                [10, 10],
                [10, 11],
              ],
            ],
          },
        },
      ],
    });
    expect(coastDistanceKm(multi, 10.5, 10, 60)).toBeCloseTo(0, 3);
  });

  describe("a shore that ends on the date line", () => {
    const dateLine = buildCoastIndex({
      type: "FeatureCollection",
      features: [
        {
          geometry: {
            type: "LineString",
            coordinates: [
              [179, 0],
              [180, 0],
            ],
          },
        },
      ],
    });

    it("is found from its own side", () => {
      expect(coastDistanceKm(dateLine, 0.1, 179.5, 60)).toBeCloseTo(11.12, 1);
    });

    it("is found from across the date line", () => {
      // 0.1° east of its end and 0.1° north: the diagonal of an 11.1 km square.
      expect(coastDistanceKm(dateLine, 0.1, -179.9, 60)).toBeCloseTo(15.72, 1);
    });
  });
});

// Build-only: distance from a point to the Natural Earth coastline.
import { KM_PER_DEGREE } from "@/constants/Location";

type Position = [number, number] | number[];
type Geometry =
  | { type: "LineString"; coordinates: Position[] }
  | { type: "MultiLineString"; coordinates: Position[][] };
export type CoastGeoJson = {
  type: "FeatureCollection";
  features: { geometry: Geometry | { type: string; coordinates: unknown } }[];
};

const CELL_DEGREES = 0.25;
const COLUMNS = 360 / CELL_DEGREES;

/** Coast segments, bucketed by the grid cells their bounds touch. */
export type CoastIndex = Map<number, Float64Array[]>;

const cellRow = (lat: number) => Math.floor((lat + 90) / CELL_DEGREES);
const cellCol = (lng: number) =>
  ((Math.floor((lng + 180) / CELL_DEGREES) % COLUMNS) + COLUMNS) % COLUMNS;

// A segment's own column: 180 is the last column, not the first, so a range
// across a segment never runs backwards.
const segmentCol = (lng: number) => Math.min(Math.floor((lng + 180) / CELL_DEGREES), COLUMNS - 1);

export const buildCoastIndex = (geojson: CoastGeoJson): CoastIndex => {
  const index: CoastIndex = new Map();
  const add = (a: Position, b: Position) => {
    const segment = Float64Array.of(a[0], a[1], b[0], b[1]);
    const rows = [cellRow(Math.min(a[1], b[1])), cellRow(Math.max(a[1], b[1]))];
    const cols = [segmentCol(Math.min(a[0], b[0])), segmentCol(Math.max(a[0], b[0]))];
    for (let r = rows[0]; r <= rows[1]; r++) {
      for (let c = cols[0]; c <= cols[1]; c++) {
        const key = r * COLUMNS + c;
        const bucket = index.get(key);
        if (bucket) bucket.push(segment);
        else index.set(key, [segment]);
      }
    }
  };
  const addLine = (line: Position[]) => {
    for (let i = 1; i < line.length; i++) add(line[i - 1], line[i]);
  };

  for (const { geometry } of geojson.features) {
    if (geometry.type === "LineString") addLine(geometry.coordinates as Position[]);
    if (geometry.type === "MultiLineString") {
      for (const line of geometry.coordinates as Position[][]) addLine(line);
    }
  }
  return index;
};

// Longitude difference folded into -180..180, so the date line is no edge.
const lngDelta = (lng: number, from: number) => ((((lng - from) % 360) + 540) % 360) - 180;

/** Kilometres to the nearest coast, or null when none lies within `capKm`. */
export const coastDistanceKm = (
  index: CoastIndex,
  lat: number,
  lng: number,
  capKm: number
): number | null => {
  const kmPerLngDegree = KM_PER_DEGREE * Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  const spanRows = Math.ceil(capKm / KM_PER_DEGREE / CELL_DEGREES);
  const spanCols = Math.min(Math.ceil(capKm / kmPerLngDegree / CELL_DEGREES), COLUMNS / 2);
  const row = cellRow(lat);
  const col = cellCol(lng);

  // Projected flat around the point; at 60 km the error is far under a kilometre.
  const project = (pLng: number, pLat: number) => [
    lngDelta(pLng, lng) * kmPerLngDegree,
    (pLat - lat) * KM_PER_DEGREE,
  ];

  let best = Infinity;
  const seen = new Set<Float64Array>();
  for (let r = row - spanRows; r <= row + spanRows; r++) {
    for (let dc = -spanCols; dc <= spanCols; dc++) {
      const bucket = index.get(r * COLUMNS + ((((col + dc) % COLUMNS) + COLUMNS) % COLUMNS));
      if (!bucket) continue;
      for (const segment of bucket) {
        if (seen.has(segment)) continue;
        seen.add(segment);
        const [ax, ay] = project(segment[0], segment[1]);
        const [bx, by] = project(segment[2], segment[3]);
        const dx = bx - ax;
        const dy = by - ay;
        const lengthSq = dx * dx + dy * dy;
        const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq));
        const distance = Math.hypot(ax + t * dx, ay + t * dy);
        if (distance < best) best = distance;
      }
    }
  }
  return best <= capKm ? best : null;
};

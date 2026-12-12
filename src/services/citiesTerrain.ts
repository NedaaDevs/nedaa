// Terrain reads from an open cities database; a v1 pack has no terrain column.
import { CITIES_META_KEY } from "@/constants/Cities";
import {
  TERRAIN_NEAREST_CITY_KM,
  TERRAIN_QUERY,
  toTerrain,
  type Terrain,
} from "@/constants/Terrain";
import type { SQLiteDatabase } from "expo-sqlite";

import type { NearestCity } from "@/types/cities";

/** The part of an expo-sqlite database these reads use. */
export type TerrainDb = Pick<SQLiteDatabase, "getFirstAsync" | "getAllAsync">;

export const hasTerrainColumn = async (db: TerrainDb): Promise<boolean> => {
  const columns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(city)", []);
  return columns.some((column) => column.name === "terrain");
};

/** A city's terrain from a database known to have the column. */
const selectTerrain = async (db: TerrainDb, gid: number): Promise<Terrain | null> => {
  const row = await db.getFirstAsync<{ terrain: number | null }>(
    "SELECT terrain FROM city WHERE gid = ?",
    [gid]
  );
  return toTerrain(row?.terrain);
};

/** A city's terrain; null without a row, a value or the column. */
export const readTerrain = async (db: TerrainDb, gid: number): Promise<Terrain | null> =>
  (await hasTerrainColumn(db)) ? selectTerrain(db, gid) : null;

/** The `meta.version` a pack was built as, such as "v2". */
export const readPackVersion = async (db: TerrainDb): Promise<string | null> => {
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = ?", [
    CITIES_META_KEY.VERSION,
  ]);
  return row?.value ?? null;
};

/** A city's terrain; a v1 pack answers from the bundled seed. */
export const terrainOfCity = async (
  gid: number,
  active: TerrainDb,
  seed: () => Promise<TerrainDb>
): Promise<Terrain | null> =>
  (await hasTerrainColumn(active)) ? selectTerrain(active, gid) : readTerrain(await seed(), gid);

/** What a place's terrain is looked up by. */
export type TerrainQuery =
  | { kind: typeof TERRAIN_QUERY.CITY; gid: number }
  | { kind: typeof TERRAIN_QUERY.POINT; latitude: number; longitude: number };

type TerrainLookups = {
  terrainOfCity: (gid: number) => Promise<Terrain | null>;
  nearestCity: (latitude: number, longitude: number) => Promise<NearestCity | null>;
};

/** A chosen city's own terrain, or the nearest city's within reach of a point. */
export const resolvePlaceTerrain = async (
  query: TerrainQuery,
  lookups: TerrainLookups
): Promise<Terrain | null> => {
  if (query.kind === TERRAIN_QUERY.CITY) return lookups.terrainOfCity(query.gid);
  const nearest = await lookups.nearestCity(query.latitude, query.longitude);
  if (!nearest || nearest.distanceKm > TERRAIN_NEAREST_CITY_KM) return null;
  return lookups.terrainOfCity(nearest.city.gid);
};

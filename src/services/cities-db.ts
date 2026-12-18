import * as SQLite from "expo-sqlite";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { Asset } from "expo-asset";

// Constants
import { CITIES_DB_NAME, CITIES_SEED_DB_NAME, FTS_DB_OPEN_OPTIONS } from "@/constants/DB";
import {
  CITY_SPELLINGS,
  NEAREST_CITY_INITIAL_DEGREES,
  NEAREST_CITY_MAX_DEGREES,
} from "@/constants/Cities";
import { appGroupId } from "@/constants/App";
import { KM_PER_DEGREE } from "@/constants/Location";

// Enums
import { PlatformType } from "@/enums/app";

// Types
import type { Terrain } from "@/constants/Terrain";
import {
  CitiesTier,
  type CitiesTierValue,
  type CitySearchResult,
  type NearestCity,
} from "@/types/cities";

// Services
import { activeTier } from "@/services/citiesDbStrategy";
import {
  hasTerrainColumn,
  readPackVersion,
  resolvePlaceTerrain,
  terrainOfCity,
  type TerrainQuery,
} from "@/services/citiesTerrain";

// Utils
import { stripTashkeel } from "@/utils/tashkeel";
import { boundingBoxFor, longitudeRanges, type BoundingBox } from "@/utils/cities";
import { calculateDistance } from "@/utils/location";
import { AppLogger } from "@/utils/appLogger";
import { writeFileSync } from "@/utils/writeFileSync";
import { createUnclosedConnections } from "@/utils/closeDatabase";

const log = AppLogger.create("location");

/** Bump when the bundled seed is regenerated so installed copies are replaced. */
const SEED_VERSION = 2;

// iOS keeps app databases in the shared app-group container so widgets can read them;
// Android has no equivalent, so the document directory is used.
const getDbDirectory = () => {
  if (Platform.OS === PlatformType.IOS) {
    return Paths.appleSharedContainers?.[appGroupId] ?? Paths.document;
  }
  return Paths.document;
};

/** Shorter prefixes fit too many spellings to say which city is meant. */
const MIN_SPELLING_PREFIX = 3;

const quotedPrefix = (word: string) => `"${word.replace(/"/g, '""')}"*`;

/** The word as typed, or any stored spelling of the name it begins. */
const wordQuery = (word: string): string => {
  const typed = word.toLowerCase();
  const stored =
    typed.length < MIN_SPELLING_PREFIX
      ? []
      : Object.entries(CITY_SPELLINGS)
          .filter(([spelling]) => spelling.startsWith(typed))
          .map(([, name]) => name);
  if (stored.length === 0) return quotedPrefix(word);

  return `(${[word, ...stored].map(quotedPrefix).join(" OR ")})`;
};

/**
 * An FTS5 MATCH expression, or null when the query has no searchable content. Every
 * name variant is indexed in one table, so a Latin or Arabic query reaches the same row.
 * Tashkeel is stripped because stored names are unvocalized.
 */
export const buildFtsQuery = (query: string): string | null => {
  const tokens = stripTashkeel(query)
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean);
  if (tokens.length === 0) return null;

  // FTS5 takes no implicit AND beside a bracketed group.
  return tokens.map(wordQuery).join(" AND ");
};

/** The closest candidate to a point, or null when there are none. */
export const pickNearest = (
  latitude: number,
  longitude: number,
  candidates: CitySearchResult[]
): NearestCity | null => {
  let best: NearestCity | null = null;

  for (const city of candidates) {
    const distanceKm = calculateDistance(latitude, longitude, city.latitude, city.longitude);
    if (!best || distanceKm < best.distanceKm) best = { city, distanceKm };
  }

  return best;
};

// One copy at a time: a second open would delete the file the first is copying.
let seedCopy: Promise<void> | null = null;

const ensureSeedCopied = (): Promise<void> => {
  seedCopy ??= copySeed().catch((error: unknown) => {
    seedCopy = null;
    throw error;
  });
  return seedCopy;
};

const copySeed = async (): Promise<void> => {
  const targetDir = getDbDirectory();
  const targetFile = new File(targetDir, CITIES_SEED_DB_NAME);
  const versionFile = new File(targetDir, `${CITIES_SEED_DB_NAME}.version`);

  const installedVersion = versionFile.exists ? versionFile.textSync() : null;
  if (targetFile.exists && installedVersion === String(SEED_VERSION)) return;

  if (targetFile.exists) targetFile.delete();
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = new File(targetDir, `${CITIES_SEED_DB_NAME}${suffix}`);
    if (sidecar.exists) sidecar.delete();
  }

  const [asset] = await Asset.loadAsync(require("../../assets/db/cities-seed.db"));
  if (!asset.localUri) throw new Error("[Cities-DB] Failed to load cities-seed.db asset");

  await new File(asset.localUri).copy(targetFile);
  if (targetFile.size === 0) {
    throw new Error("[Cities-DB] cities-seed.db copy produced an empty file");
  }

  // The marker is written only after a verified non-empty copy, so an interrupted copy
  // is never stamped installed and the next open re-copies instead.
  if (versionFile.exists) versionFile.delete();
  versionFile.create();
  writeFileSync(versionFile, String(SEED_VERSION));
  log.i("CitiesDB", `installed seed v${SEED_VERSION}`);
};

export const isFullPackInstalled = (): boolean => {
  const file = new File(getDbDirectory(), CITIES_DB_NAME);
  return file.exists && file.size > 0;
};

export const getInstalledTier = (): CitiesTierValue => activeTier(isFullPackInstalled());

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let openedTier: CitiesTierValue | null = null;
// The seed opened beside a v1 pack, which has no terrain of its own.
let seedPromise: Promise<SQLite.SQLiteDatabase> | null = null;
// While a pack replaces cities.db, reads go to the seed, which stays in place.
let installing = false;

/** Holds reads off cities.db while an install replaces it. */
export const holdForInstall = (on: boolean): void => {
  installing = on;
};

// Detaches the cached connection so the next query reopens. Synchronous, so a caller that
// only needs a reopen never races a half-cleared cache.
const detachCitiesDb = (): Promise<SQLite.SQLiteDatabase> | null => {
  const previous = dbPromise;
  dbPromise = null;
  openedTier = null;
  return previous;
};

// Detached connections whose close did not happen; each later invalidate
// closes them first. Seed connections are kept apart: that file is never
// replaced.
const unclosed = createUnclosedConnections("CitiesDB.close");
const unclosedSeeds = createUnclosedConnections("CitiesDB.seedClose");

/**
 * Drops the open connection and resolves true once the files are safe to replace.
 * Callers that delete or overwrite the database must await this and honour `false`:
 * unlinking a file whose WAL index is still mapped raises SIGBUS in the next reader.
 */
export const invalidateCitiesDb = async (): Promise<boolean> => {
  const seed = seedPromise;
  seedPromise = null;
  // The seed file stays in place, so its close never blocks a replacement.
  void (seed ?? Promise.resolve(null)).catch(() => null).then((db) => unclosedSeeds.closeAll(db));
  const previous = detachCitiesDb();
  let db: SQLite.SQLiteDatabase | null = null;
  try {
    db = previous ? await previous : null;
  } catch {
    // The open itself failed, so nothing holds the file.
  }
  return unclosed.closeAll(db);
};

const openDatabase = (): Promise<SQLite.SQLiteDatabase> => {
  const tier = installing ? CitiesTier.SEED : getInstalledTier();
  // A finished download changes the tier underneath an open connection. No file is
  // replaced on this path, so the close can settle in the background; the detach is
  // synchronous, so the reopen below never sees the old connection.
  if (dbPromise && openedTier !== tier) void invalidateCitiesDb();

  if (!dbPromise) {
    openedTier = tier;
    dbPromise = (async () => {
      try {
        if (tier === CitiesTier.SEED) await ensureSeedCopied();
        const name = tier === CitiesTier.FULL ? CITIES_DB_NAME : CITIES_SEED_DB_NAME;
        return await SQLite.openDatabaseAsync(name, FTS_DB_OPEN_OPTIONS, getDbDirectory().uri);
      } catch (error) {
        dbPromise = null;
        openedTier = null;
        log.e("CitiesDB", "open failed", error instanceof Error ? error : undefined);
        throw error;
      }
    })();
  }

  return dbPromise;
};

const openSeedDatabase = (): Promise<SQLite.SQLiteDatabase> => {
  seedPromise ??= (async () => {
    try {
      await ensureSeedCopied();
      return await SQLite.openDatabaseAsync(
        CITIES_SEED_DB_NAME,
        FTS_DB_OPEN_OPTIONS,
        getDbDirectory().uri
      );
    } catch (error) {
      seedPromise = null;
      throw error;
    }
  })();
  return seedPromise;
};

export type CityRow = {
  gid: number;
  name: string;
  lat: number;
  lng: number;
  cc: string;
  pop: number;
  timezone: string;
  country_name: string | null;
  country_ar: string | null;
  country_ur: string | null;
  country_ms: string | null;
  region_code: string | null;
  region_name: string | null;
  region_ar: string | null;
  region_ur: string | null;
  region_ms: string | null;
  name_ar: string | null;
  name_ur: string | null;
  name_ms: string | null;
};

const SELECT_CITY = `
  SELECT c.gid, c.name, c.lat, c.lng, c.cc, c.pop, t.name AS timezone,
         o.name AS country_name, o.name_ar AS country_ar, o.name_ur AS country_ur, o.name_ms AS country_ms,
         a.code AS region_code, a.name AS region_name, a.name_ar AS region_ar, a.name_ur AS region_ur, a.name_ms AS region_ms,
         (SELECT name FROM city_name WHERE gid = c.gid AND lang = 'ar') AS name_ar,
         (SELECT name FROM city_name WHERE gid = c.gid AND lang = 'ur') AS name_ur,
         (SELECT name FROM city_name WHERE gid = c.gid AND lang = 'ms') AS name_ms
  FROM city c
  JOIN tz t ON t.id = c.tz_id
  LEFT JOIN country o ON o.cc = c.cc
  LEFT JOIN admin1 a ON a.cc = c.cc AND a.code = c.admin1
`;

// Country and region are outer-joined so a code the reference tables happen not to
// cover cannot make a city disappear from search results without any error. The tz
// join stays inner because a city with no timezone must never be selectable.
export const toSearchResult = (row: CityRow): CitySearchResult => ({
  gid: row.gid,
  name: row.name,
  names: { ar: row.name_ar, ur: row.name_ur, ms: row.name_ms },
  latitude: row.lat,
  longitude: row.lng,
  countryCode: row.cc,
  country: {
    name: row.country_name ?? row.cc,
    names: { ar: row.country_ar, ur: row.country_ur, ms: row.country_ms },
  },
  region:
    row.region_code && row.region_name
      ? {
          code: row.region_code,
          name: row.region_name,
          names: { ar: row.region_ar, ur: row.region_ur, ms: row.region_ms },
        }
      : null,
  population: row.pop,
  timezone: row.timezone,
});

const searchCities = async (query: string, limit = 40): Promise<CitySearchResult[]> => {
  const match = buildFtsQuery(query);
  if (!match) return [];

  const db = await openDatabase();
  const rows = await db.getAllAsync<CityRow>(
    `${SELECT_CITY}
     WHERE c.gid IN (SELECT gid FROM city_fts WHERE city_fts MATCH ?)
     ORDER BY c.pop DESC
     LIMIT ?`,
    [match, limit]
  );

  return rows.map(toSearchResult);
};

const getCity = async (gid: number): Promise<CitySearchResult | null> => {
  const db = await openDatabase();
  const row = await db.getFirstAsync<CityRow>(`${SELECT_CITY} WHERE c.gid = ?`, [gid]);
  return row ? toSearchResult(row) : null;
};

/**
 * Nearest city to a coordinate, searched in a widening window. Returns null when
 * nothing is found within the widest window, which leaves the caller to obtain a
 * timezone some other way rather than guessing one.
 */
const findNearestCity = async (latitude: number, longitude: number): Promise<NearestCity | null> =>
  nearestCityIn(await openDatabase(), latitude, longitude);

type RowReader = Pick<SQLite.SQLiteDatabase, "getAllAsync">;

/** Every city row in a box, either side of ±180 when it crosses. */
const citiesInBox = (db: RowReader, box: BoundingBox): Promise<CityRow[]> => {
  const ranges = longitudeRanges(box);
  const lng = ranges.map(() => "c.lng BETWEEN ? AND ?").join(" OR ");
  return db.getAllAsync<CityRow>(`${SELECT_CITY} WHERE c.lat BETWEEN ? AND ? AND (${lng})`, [
    box.minLat,
    box.maxLat,
    ...ranges.flat(),
  ]);
};

const nearestCityIn = async (
  db: SQLite.SQLiteDatabase,
  latitude: number,
  longitude: number
): Promise<NearestCity | null> => {
  for (
    let degrees = NEAREST_CITY_INITIAL_DEGREES;
    degrees <= NEAREST_CITY_MAX_DEGREES;
    degrees *= 2
  ) {
    const rows = await citiesInBox(db, boundingBoxFor(latitude, longitude, degrees));
    if (rows.length === 0) continue;

    return pickNearest(latitude, longitude, rows.map(toSearchResult));
  }

  return null;
};

/** Every city within `km` of a point in `db`, nearest first. */
export const citiesWithinIn = async (
  db: RowReader,
  latitude: number,
  longitude: number,
  km: number
): Promise<NearestCity[]> => {
  const rows = await citiesInBox(db, boundingBoxFor(latitude, longitude, km / KM_PER_DEGREE));
  return rows
    .map(toSearchResult)
    .map((city) => ({
      city,
      distanceKm: calculateDistance(latitude, longitude, city.latitude, city.longitude),
    }))
    .filter(({ distanceKm }) => distanceKm <= km)
    .sort((a, b) => a.distanceKm - b.distanceKm);
};

const citiesWithin = async (latitude: number, longitude: number, km: number) =>
  citiesWithinIn(await openDatabase(), latitude, longitude, km);

/** True when some city of `countryCode` in `db` keeps the clock of `zone`. */
export const countryUsesZoneIn = async (
  db: RowReader,
  countryCode: string,
  zone: string
): Promise<boolean> => {
  const rows = await db.getAllAsync<{ found: number }>(
    "SELECT 1 AS found FROM city c JOIN tz t ON t.id = c.tz_id WHERE c.cc = ? AND t.name = ? LIMIT 1",
    [countryCode, zone]
  );
  return rows.length > 0;
};

const countryUsesZone = async (countryCode: string, zone: string) =>
  countryUsesZoneIn(await openDatabase(), countryCode, zone);

const cityTerrain = async (gid: number): Promise<Terrain | null> =>
  terrainOfCity(gid, await openDatabase(), openSeedDatabase);

/** The nearest city with a terrain: the seed's beside a v1 pack. */
const nearestTerrainCity = async (latitude: number, longitude: number) => {
  const active = await openDatabase();
  const source = (await hasTerrainColumn(active)) ? active : await openSeedDatabase();
  return nearestCityIn(source, latitude, longitude);
};

/** The terrain of the place a hero names; null where none is known. */
const getPlaceTerrain = (query: TerrainQuery): Promise<Terrain | null> =>
  resolvePlaceTerrain(query, { terrainOfCity: cityTerrain, nearestCity: nearestTerrainCity });

/** The installed full pack's version; null while only the seed is installed. */
export const getPackVersion = async (): Promise<string | null> =>
  isFullPackInstalled() ? readPackVersion(await openDatabase()) : null;

export const CitiesDB = {
  getPlaceTerrain,
  getPackVersion,
  searchCities,
  getCity,
  findNearestCity,
  citiesWithin,
  countryUsesZone,
  isFullPackInstalled,
  getInstalledTier,
  invalidate: invalidateCitiesDb,
};

export default CitiesDB;

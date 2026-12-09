import { TERRAIN, TERRAIN_NEAREST_CITY_KM, TERRAIN_QUERY } from "@/constants/Terrain";
import {
  hasTerrainColumn,
  resolvePlaceTerrain,
  terrainOfCity,
  readPackVersion,
  readTerrain,
  type TerrainDb,
} from "@/services/citiesTerrain";
import type { CitySearchResult } from "@/types/cities";

const { DatabaseSync } = jest.requireActual<{
  DatabaseSync: new (path: string) => {
    exec: (sql: string) => void;
    prepare: (sql: string) => {
      get: (...params: unknown[]) => unknown;
      all: (...params: unknown[]) => unknown[];
    };
  };
}>("node:sqlite");

// A pack's city table as each version builds it.
const V1_CITY = `CREATE TABLE city(gid INTEGER PRIMARY KEY, name TEXT NOT NULL, ascii TEXT,
  lat REAL NOT NULL, lng REAL NOT NULL, cc TEXT NOT NULL, admin1 TEXT, pop INTEGER NOT NULL,
  tz_id INTEGER NOT NULL)`;
const V2_CITY = V1_CITY.replace(
  "tz_id INTEGER NOT NULL)",
  "tz_id INTEGER NOT NULL, terrain INTEGER)"
);

const packDb = (cityTable: string, version: string | null): TerrainDb => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL); ${cityTable};`);
  if (version) db.exec(`INSERT INTO meta VALUES ('version', '${version}')`);
  return {
    getFirstAsync: async <T>(sql: string, params: unknown[] = []) =>
      (db.prepare(sql).get(...params) as T | undefined) ?? null,
    getAllAsync: async <T>(sql: string, params: unknown[] = []) =>
      db.prepare(sql).all(...params) as T[],
    execAsync: async (sql: string) => db.exec(sql),
  } as unknown as TerrainDb;
};

const insert = async (db: TerrainDb, sql: string) =>
  (db as unknown as { execAsync: (sql: string) => Promise<void> }).execAsync(sql);

describe("hasTerrainColumn", () => {
  it("finds the column in a v2 pack", async () => {
    expect(await hasTerrainColumn(packDb(V2_CITY, "v2"))).toBe(true);
  });

  it("finds none in a v1 pack", async () => {
    expect(await hasTerrainColumn(packDb(V1_CITY, "v1"))).toBe(false);
  });
});

describe("readTerrain", () => {
  it("reads a city's terrain", async () => {
    const db = packDb(V2_CITY, "v2");
    await insert(
      db,
      `INSERT INTO city VALUES (110690, 'Abha', NULL, 18.2, 42.5, 'SA', NULL, 1, 1, 5)`
    );
    expect(await readTerrain(db, 110690)).toBe(TERRAIN.MOUNTAINS);
  });

  it("answers null for a city with no terrain", async () => {
    const db = packDb(V2_CITY, "v2");
    await insert(db, `INSERT INTO city VALUES (1, 'Shoal', NULL, 0, 0, 'MU', NULL, 1, 1, NULL)`);
    expect(await readTerrain(db, 1)).toBeNull();
  });

  it("answers null for a stored value the app does not know", async () => {
    const db = packDb(V2_CITY, "v2");
    await insert(db, `INSERT INTO city VALUES (2, 'Later', NULL, 0, 0, 'SA', NULL, 1, 1, 42)`);
    expect(await readTerrain(db, 2)).toBeNull();
  });

  it("answers null for a city the database lacks", async () => {
    expect(await readTerrain(packDb(V2_CITY, "v2"), 999)).toBeNull();
  });

  it("answers null from a v1 pack instead of failing", async () => {
    const db = packDb(V1_CITY, "v1");
    await insert(
      db,
      `INSERT INTO city VALUES (110690, 'Abha', NULL, 18.2, 42.5, 'SA', NULL, 1, 1)`
    );
    await expect(readTerrain(db, 110690)).resolves.toBeNull();
  });
});

describe("readPackVersion", () => {
  it("reads the version row", async () => {
    expect(await readPackVersion(packDb(V1_CITY, "v1"))).toBe("v1");
  });

  it("answers null without one", async () => {
    expect(await readPackVersion(packDb(V1_CITY, null))).toBeNull();
  });
});

describe("terrainOfCity", () => {
  const seedWith = async (rows: string) => {
    const seed = packDb(V2_CITY, "v2");
    if (rows) await insert(seed, rows);
    return seed;
  };

  it("reads a v2 pack without opening the seed", async () => {
    const active = packDb(V2_CITY, "v2");
    await insert(
      active,
      `INSERT INTO city VALUES (105343, 'Jeddah', NULL, 21.5, 39.2, 'SA', NULL, 1, 1, 1)`
    );
    const seed = jest.fn();
    expect(await terrainOfCity(105343, active, seed)).toBe(TERRAIN.COAST);
    expect(seed).not.toHaveBeenCalled();
  });

  it("reads a v2 pack's schema once", async () => {
    const active = packDb(V2_CITY, "v2");
    const schemaReads = jest.spyOn(active, "getAllAsync");
    await terrainOfCity(105343, active, jest.fn());
    expect(schemaReads).toHaveBeenCalledTimes(1);
  });

  it("takes a v1 pack's city from the seed when the seed holds it", async () => {
    const active = packDb(V1_CITY, "v1");
    const seed = await seedWith(
      `INSERT INTO city VALUES (105343, 'Jeddah', NULL, 21.5, 39.2, 'SA', NULL, 1, 1, 1)`
    );
    expect(await terrainOfCity(105343, active, async () => seed)).toBe(TERRAIN.COAST);
  });

  it("leaves a v1 pack's city unknown when the seed lacks it", async () => {
    const active = packDb(V1_CITY, "v1");
    const seed = await seedWith("");
    expect(await terrainOfCity(7, active, async () => seed)).toBeNull();
  });
});

describe("resolvePlaceTerrain", () => {
  const city = (gid: number) => ({ gid }) as CitySearchResult;
  const lookups = (distanceKm: number | null) => ({
    terrainOfCity: jest.fn(async (gid: number) => (gid === 108410 ? TERRAIN.DESERT : null)),
    nearestCity: jest.fn(async () =>
      distanceKm === null ? null : { city: city(108410), distanceKm }
    ),
  });

  it("reads a chosen city by its id", async () => {
    const found = lookups(null);
    const query = { kind: TERRAIN_QUERY.CITY, gid: 108410 } as const;
    expect(await resolvePlaceTerrain(query, found)).toBe(TERRAIN.DESERT);
    expect(found.nearestCity).not.toHaveBeenCalled();
  });

  const point = { kind: TERRAIN_QUERY.POINT, latitude: 24.7, longitude: 46.7 } as const;

  it("takes the nearest city's terrain within reach", async () => {
    expect(await resolvePlaceTerrain(point, lookups(12))).toBe(TERRAIN.DESERT);
  });

  it("takes it at exactly the reach", async () => {
    expect(await resolvePlaceTerrain(point, lookups(TERRAIN_NEAREST_CITY_KM))).toBe(TERRAIN.DESERT);
  });

  it("shows none past the reach", async () => {
    const far = lookups(TERRAIN_NEAREST_CITY_KM + 0.1);
    expect(await resolvePlaceTerrain(point, far)).toBeNull();
    expect(far.terrainOfCity).not.toHaveBeenCalled();
  });

  it("shows none when no city is found", async () => {
    expect(await resolvePlaceTerrain(point, lookups(null))).toBeNull();
  });
});

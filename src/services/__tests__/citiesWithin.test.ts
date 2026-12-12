import path from "node:path";

import { CITY_ROW_TRUST_KM } from "@/constants/CityCheck";
import { citiesWithinIn, countryUsesZoneIn } from "@/services/cities-db";
import type { NearestCity } from "@/types/cities";
import type { Coords } from "@/types/location";
import { cityForDevice } from "@/utils/cityCheck/deviceCity";

type Sync = {
  exec: (sql: string) => void;
  prepare: (sql: string) => { all: (...params: unknown[]) => unknown[] };
};
const { DatabaseSync } = jest.requireActual<{
  DatabaseSync: new (file: string, options?: { readOnly?: boolean }) => Sync;
}>("node:sqlite");

const SEED_FILE = path.join(__dirname, "../../../assets/db/cities-seed.db");
// The reads SELECT_CITY joins; the pack and the seed share them.
const TABLES = ["city", "tz", "country", "admin1", "city_name"];

const reader = (db: Sync) =>
  ({
    getAllAsync: async <T>(sql: string, params: unknown[] = []) =>
      db.prepare(sql).all(...params) as T[],
  }) as unknown as Parameters<typeof citiesWithinIn>[0];

const seed = new DatabaseSync(SEED_FILE, { readOnly: true });

/** The seed's tables plus the full pack's Badajoz and Elvas, which it lacks. */
const borderPack = (): Sync => {
  const db = new DatabaseSync(":memory:");
  db.exec(`ATTACH '${SEED_FILE}' AS seed`);
  for (const table of TABLES) db.exec(`CREATE TABLE ${table} AS SELECT * FROM seed.${table}`);
  db.exec(`INSERT INTO city (gid, name, lat, lng, cc, admin1, pop, tz_id)
    VALUES (2521420, 'Badajoz', 38.87789, -6.97061, 'ES', '57', 150530,
      (SELECT id FROM tz WHERE name = 'Europe/Madrid')),
    (2268615, 'Elvas', 38.8815, -7.16282, 'PT', '16', 9904,
      (SELECT id FROM tz WHERE name = 'Europe/Lisbon'))`);
  return db;
};

/** The seed's tables plus a town either side of 180 in Fiji. */
const antimeridianPack = (): Sync => {
  const db = new DatabaseSync(":memory:");
  db.exec(`ATTACH '${SEED_FILE}' AS seed`);
  for (const table of TABLES) db.exec(`CREATE TABLE ${table} AS SELECT * FROM seed.${table}`);
  // The copied table has no key to number a new row, so it gets one by hand.
  db.exec(`INSERT INTO tz (id, name) SELECT MAX(id) + 1, 'Pacific/Fiji' FROM tz`);
  db.exec(`INSERT INTO city (gid, name, lat, lng, cc, admin1, pop, tz_id)
    VALUES (9000001, 'East', -16.8, 179.95, 'FJ', NULL, 6000,
      (SELECT id FROM tz WHERE name = 'Pacific/Fiji')),
    (9000002, 'West', -16.8, -179.95, 'FJ', NULL, 6000,
      (SELECT id FROM tz WHERE name = 'Pacific/Fiji'))`);
  return db;
};

let mockDb = reader(seed);
let mockPhoneZone: string | null = "Asia/Riyadh";

jest.mock("@/services/cities-db", () => {
  const actual = jest.requireActual("@/services/cities-db");
  const FAR_KM = 400;
  return {
    ...actual,
    CitiesDB: {
      findNearestCity: async (lat: number, lng: number) =>
        ((await actual.citiesWithinIn(mockDb, lat, lng, FAR_KM)) as NearestCity[])[0] ?? null,
      citiesWithin: (lat: number, lng: number, km: number) =>
        actual.citiesWithinIn(mockDb, lat, lng, km),
      countryUsesZone: (cc: string, zone: string) => actual.countryUsesZoneIn(mockDb, cc, zone),
    },
  };
});
jest.mock("@/utils/phoneZone", () => ({ readPhoneZone: () => mockPhoneZone }));

const NOW = Date.UTC(2026, 11, 9, 12);
const RIYADH: Coords = { latitude: 24.6877, longitude: 46.7218 };
const TAIF: Coords = { latitude: 21.2703, longitude: 40.4158 };
// About 55 km north of Tabuk, with no seed city within 25 km.
const NEAR_TABUK: Coords = { latitude: 28.9, longitude: 36.5715 };
const EMPTY_QUARTER: Coords = { latitude: 20.0, longitude: 50.0 };
const BADAJOZ_ELVAS: Coords = { latitude: 38.88, longitude: -7.07 };

beforeEach(() => {
  mockDb = reader(seed);
  mockPhoneZone = "Asia/Riyadh";
});

describe("citiesWithinIn", () => {
  it("lists the seed's cities near Riyadh, nearest first, all within the radius", async () => {
    const near = await citiesWithinIn(
      reader(seed),
      RIYADH.latitude,
      RIYADH.longitude,
      CITY_ROW_TRUST_KM
    );
    expect(near[0].city.name).toBe("Riyadh");
    expect(near.every(({ distanceKm }) => distanceKm <= CITY_ROW_TRUST_KM)).toBe(true);
    expect(near.map(({ distanceKm }) => distanceKm)).toEqual(
      near.map(({ distanceKm }) => distanceKm).sort((a, b) => a - b)
    );
  });

  it("finds both sides of the Badajoz and Elvas border in the pack", async () => {
    const near = await citiesWithinIn(
      reader(borderPack()),
      BADAJOZ_ELVAS.latitude,
      BADAJOZ_ELVAS.longitude,
      CITY_ROW_TRUST_KM
    );
    expect(near.map(({ city }) => city.timezone).sort()).toEqual([
      "Europe/Lisbon",
      "Europe/Madrid",
    ]);
  });

  it("finds a town across 180 from the point", async () => {
    const near = await citiesWithinIn(reader(antimeridianPack()), -16.8, 179.9, CITY_ROW_TRUST_KM);
    expect(near.map(({ city }) => city.name)).toEqual(["East", "West"]);
  });
});

describe("countryUsesZoneIn", () => {
  it.each([
    ["SA", "Asia/Riyadh", true],
    ["AE", "Asia/Dubai", true],
    ["AE", "Asia/Muscat", false],
    ["SA", "Asia/Kuwait", false],
  ])("%s keeps %s: %s", async (cc, zone, used) => {
    await expect(countryUsesZoneIn(reader(seed), cc, zone)).resolves.toBe(used);
  });
});

describe("cityForDevice on the seed", () => {
  it("names Riyadh's centre from its row", async () => {
    expect((await cityForDevice(RIYADH, NOW))?.name).toBe("Riyadh");
  });

  it("names Taif from its row", async () => {
    expect((await cityForDevice(TAIF, NOW))?.countryCode).toBe("SA");
  });

  it("leaves a village near Tabuk to the server", async () => {
    await expect(cityForDevice(NEAR_TABUK, NOW)).resolves.toBeNull();
  });

  it("leaves the empty desert to the server", async () => {
    await expect(cityForDevice(EMPTY_QUARTER, NOW)).resolves.toBeNull();
  });
});

describe("cityForDevice on the full pack", () => {
  it("leaves the Badajoz and Elvas border to the server", async () => {
    mockDb = reader(borderPack());
    mockPhoneZone = "Europe/Madrid";
    await expect(cityForDevice(BADAJOZ_ELVAS, NOW)).resolves.toBeNull();
  });
});

#!/usr/bin/env bun
// Builds the cities databases from the GeoNames dumps.
//
// Two tiers share one schema so the app's query code is tier-agnostic:
//   assets/db/cities-seed.db   the largest cities, bundled in the binary
//   local-data/geonames/cities.db   every city, uploaded to the CDN
//
// Dumps are cached under local-data/geonames (git-excluded) and total ~940MB unpacked.
// Each city's terrain comes from the datasets cached under local-data/terrain.
// Needs curl, unzip, shasum and 7zz (7-Zip) on the PATH.
import { Database } from "bun:sqlite";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { $ } from "bun";

import { CITY_LANGS, type CityLang } from "@/types/cities";
import {
  parseCityLine,
  parseAlternateNameLine,
  pickPreferredName,
  sanitizeName,
  type ParsedCity,
} from "@/utils/geonames";
import { CITIES_META_KEY } from "@/constants/Cities";
import { TERRAIN, type Terrain } from "@/constants/Terrain";
import {
  TERRAIN_SOURCE,
  classifyTerrain,
  koppenCode,
  toLandform,
  type Landform,
  type TerrainInputs,
  type TerrainSource,
} from "@/utils/terrain/rule";
import { openGeoRaster, type ByteSource, type GeoRaster } from "@/utils/terrain/tiff";
import { parseDbf } from "@/utils/terrain/dbf";
import { commonestNear } from "@/utils/terrain/sample";
import { buildCoastIndex, coastDistanceKm, type CoastGeoJson } from "@/utils/terrain/coast";

const DUMP_DIR = "local-data/geonames";
const SEED_DB_PATH = "assets/db/cities-seed.db";
const FULL_DB_PATH = `${DUMP_DIR}/cities.db`;
const SEED_CITY_COUNT = 2500;

// Artifact version, not a data date: bump to v2, v3, … whenever a new pack is uploaded.
// It must match CITIES_PACK_VERSION in src/constants/Cities.ts and the CDN path.
const PACK_VERSION = "v2";

const DUMPS = [
  "cities5000.zip",
  "alternateNamesV2.zip",
  "admin1CodesASCII.txt",
  "countryInfo.txt",
] as const;

const ensureDumps = async () => {
  mkdirSync(DUMP_DIR, { recursive: true });
  for (const file of DUMPS) {
    const target = `${DUMP_DIR}/${file}`;
    const unpacked = target.replace(/\.zip$/, ".txt");
    if (existsSync(unpacked)) continue;

    if (!existsSync(target)) {
      console.log(`downloading ${file}`);
      await $`curl -sSfo ${target} https://download.geonames.org/export/dump/${file}`;
    }
    if (file.endsWith(".zip")) await $`unzip -oq ${target} -d ${DUMP_DIR}`;
  }
};

const TERRAIN_DIR = "local-data/terrain";

// Public datasets; each is downloaded once, checked, and never committed.
const TERRAIN_INPUTS = {
  // Beck et al. (2023), CC BY 4.0: doi:10.6084/m9.figshare.21789074
  climate: {
    file: "koppen_geiger_tif.zip",
    url: "https://ndownloader.figshare.com/files/61012822",
    sha256: "bb84453d4541f1a0bc5a804ead83f483c19ce70f16a5197f6d3a7b6a63e65562",
  },
  // U.S. Geological Survey, public domain: doi:10.5066/P9DO61LP
  landform: {
    file: "USGSEsriTNCWorldTerrestrialEcosystems2020.mpkx",
    url: "https://www.sciencebase.gov/catalog/file/get/6296791ed34ec53d276bb293?f=__disk__8f%2F6d%2F7a%2F8f6d7a1a72784bc0a890073c4c4d5bbea80c7479",
    sha256: "a8442d4fcef7d2cf2948dc92db38f43217e56e8ff5e48b12265f3ffcb1ee1d81",
  },
  // Natural Earth, public domain.
  coast: {
    file: "ne_10m_coastline.geojson",
    url: "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_coastline.geojson",
    sha256: "6f75ae0e0de157b14946e2255eb1f5486d9a13819032e26d4610852d296788f6",
  },
} as const;

const CLIMATE_TIF = `${TERRAIN_DIR}/1991_2020/koppen_geiger_0p00833333.tif`;
const LANDFORM_DIR = `${TERRAIN_DIR}/wte`;
const LANDFORM_TIF = `${LANDFORM_DIR}/commondata/raster_data/WorldEcosystem.tif`;
const LANDFORM_VAT = `${LANDFORM_TIF}.vat.dbf`;

/** Cells searched around a point that falls on water: about 5 km and 1 km. */
const CLIMATE_SEARCH_CELLS = 5;
const LANDFORM_SEARCH_CELLS = 4;
/** Sea distance is measured this far; past it a city is inland. */
const COAST_SEARCH_KM = 60;

const ensureTerrainInputs = async () => {
  mkdirSync(TERRAIN_DIR, { recursive: true });
  for (const { file, url, sha256 } of Object.values(TERRAIN_INPUTS)) {
    const target = `${TERRAIN_DIR}/${file}`;
    if (existsSync(target)) continue;
    console.log(`downloading ${file}`);
    // A cut transfer stays a .part file, so the next run downloads it again.
    const part = `${target}.part`;
    // The USGS server sends no ranges and drops long HTTP/2 transfers.
    await $`curl -sSfL --http1.1 -o ${part} ${url}`;
    const [digest] = (await $`shasum -a 256 ${part}`.text()).split(" ");
    if (digest !== sha256) {
      rmSync(part);
      throw new Error(`${file}: checksum ${digest} is not the expected ${sha256}`);
    }
    renameSync(part, target);
  }
  if (!existsSync(CLIMATE_TIF)) {
    const zip = `${TERRAIN_DIR}/${TERRAIN_INPUTS.climate.file}`;
    await $`unzip -oq ${zip} 1991_2020/koppen_geiger_0p00833333.tif -d ${TERRAIN_DIR}`;
  }
  if (!existsSync(LANDFORM_TIF) || !existsSync(LANDFORM_VAT)) {
    const archive = `${TERRAIN_DIR}/${TERRAIN_INPUTS.landform.file}`;
    await $`7zz x -y -o${LANDFORM_DIR} ${archive} commondata/raster_data/WorldEcosystem.tif commondata/raster_data/WorldEcosystem.tif.vat.dbf`.quiet();
  }
};

/** Reads a file by range; close it once the build is done with it. */
const fileSource = (path: string): ByteSource & { close: () => void } => {
  const fd = openSync(path, "r");
  return {
    read: (offset, length) => {
      const buffer = new Uint8Array(length);
      // A read may return fewer bytes than asked; zero means the end.
      let filled = 0;
      while (filled < length) {
        const read = readSync(fd, buffer, filled, length - filled, offset + filled);
        if (read === 0) throw new Error(`${path}: ended ${length - filled} bytes early`);
        filled += read;
      }
      return buffer;
    },
    close: () => closeSync(fd),
  };
};

// The name a city without a terrain gets in the build's own reports.
const NO_TERRAIN = "unknown";
const terrainName = (terrain: Terrain | null) =>
  terrain === null ? NO_TERRAIN : TERRAIN_NAME[terrain];

type CityTerrain = TerrainInputs & { terrain: Terrain | null; source: TerrainSource };

const LANDFORM_ORDER: Landform[] = [];

/** Each city's terrain and the measurements that chose it. */
const computeTerrains = (cities: ParsedCity[]): Map<number, CityTerrain> => {
  const climateFile = fileSource(CLIMATE_TIF);
  const landformFile = fileSource(LANDFORM_TIF);
  try {
    return terrainsFrom(cities, openGeoRaster(climateFile), openGeoRaster(landformFile, 4096));
  } finally {
    climateFile.close();
    landformFile.close();
  }
};

const terrainsFrom = (
  cities: ParsedCity[],
  climate: GeoRaster,
  landformRaster: GeoRaster
): Map<number, CityTerrain> => {
  // Ecosystem value to the index of its landform class.
  const landformOfValue = new Map<number, number>();
  for (const record of parseDbf(readFileSync(LANDFORM_VAT))) {
    const landform = toLandform(record.LF_ClassNa ?? "");
    if (!landform) continue;
    if (!LANDFORM_ORDER.includes(landform)) LANDFORM_ORDER.push(landform);
    landformOfValue.set(Number(record.Value), LANDFORM_ORDER.indexOf(landform));
  }
  const landformCell = (row: number, col: number) => {
    const value = landformRaster.cell(row, col);
    return value === null ? null : (landformOfValue.get(value) ?? null);
  };

  const coast = buildCoastIndex(
    JSON.parse(readFileSync(`${TERRAIN_DIR}/${TERRAIN_INPUTS.coast.file}`, "utf8")) as CoastGeoJson
  );

  const out = new Map<number, CityTerrain>();
  for (const c of cities) {
    const k = climate.rowCol(c.latitude, c.longitude);
    const kValue = commonestNear(climate.cell, k.row, k.col, CLIMATE_SEARCH_CELLS, climate.width);
    const l = landformRaster.rowCol(c.latitude, c.longitude);
    const lIndex = commonestNear(
      landformCell,
      l.row,
      l.col,
      LANDFORM_SEARCH_CELLS,
      landformRaster.width
    );

    const inputs: TerrainInputs = {
      gid: c.gid,
      demM: c.demM,
      coastKm: coastDistanceKm(coast, c.latitude, c.longitude, COAST_SEARCH_KM),
      landform: lIndex === null ? null : LANDFORM_ORDER[lIndex],
      climate: kValue === null ? null : koppenCode(kValue),
    };
    out.set(c.gid, { ...inputs, ...classifyTerrain(inputs) });
  }
  return out;
};

const TERRAIN_NAME = Object.fromEntries(
  Object.entries(TERRAIN).map(([name, value]) => [value, name.toLowerCase()])
) as Record<Terrain, string>;

/** Every city's inputs and terrain, for checking a change to the rule. */
const writeTerrainTable = (cities: ParsedCity[], terrains: Map<number, CityTerrain>) => {
  const lines = ["gid\tname\tcc\tpop\tdem_m\tcoast_km\tclimate\tlandform\tterrain\tsource"];
  for (const c of cities) {
    const t = terrains.get(c.gid)!;
    lines.push(
      [
        c.gid,
        c.name,
        c.countryCode,
        c.population,
        t.demM ?? "",
        t.coastKm === null ? "" : t.coastKm.toFixed(1),
        t.climate ?? "",
        t.landform ?? "",
        terrainName(t.terrain),
        t.source,
      ].join("\t")
    );
  }
  writeFileSync(`${TERRAIN_DIR}/terrain.tsv`, `${lines.join("\n")}\n`);
};

const countBy = (values: string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const v of values) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
};

const createSchema = (db: Database) => {
  db.run(`
    CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE tz(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE country(cc TEXT PRIMARY KEY, name TEXT NOT NULL, name_ar TEXT, name_ur TEXT, name_ms TEXT) WITHOUT ROWID;
    CREATE TABLE admin1(cc TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, name_ar TEXT, name_ur TEXT, name_ms TEXT, PRIMARY KEY(cc, code)) WITHOUT ROWID;
    CREATE TABLE city(gid INTEGER PRIMARY KEY, name TEXT NOT NULL, ascii TEXT, lat REAL NOT NULL, lng REAL NOT NULL, cc TEXT NOT NULL, admin1 TEXT, pop INTEGER NOT NULL, tz_id INTEGER NOT NULL REFERENCES tz(id), terrain INTEGER);
    CREATE TABLE city_name(gid INTEGER NOT NULL, lang TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(gid, lang)) WITHOUT ROWID;
    CREATE INDEX idx_city_pop ON city(pop DESC);
    CREATE VIRTUAL TABLE city_fts USING fts5(name, gid UNINDEXED, tokenize='unicode61 remove_diacritics 2');
  `);
};

const readLines = async (path: string): Promise<string[]> =>
  (await Bun.file(path).text()).split("\n");

type NameCandidate = { name: string; isPreferred: boolean };
type LocalizedMap = Map<number, Partial<Record<CityLang, NameCandidate>>>;

/**
 * Localized names for any GeoNames entity — cities, regions and countries all carry a
 * geonameid, so one pass over the 777MB dump serves all three.
 */
const collectLocalizedNames = async (wantedGids: Set<number>): Promise<LocalizedMap> => {
  const out: LocalizedMap = new Map();

  for (const line of await readLines(`${DUMP_DIR}/alternateNamesV2.txt`)) {
    const parsed = parseAlternateNameLine(line);
    if (!parsed || !wantedGids.has(parsed.gid)) continue;

    const entry = out.get(parsed.gid) ?? {};
    const incumbent = entry[parsed.lang];
    entry[parsed.lang] = incumbent
      ? {
          name: pickPreferredName(incumbent, parsed),
          isPreferred: incumbent.isPreferred || parsed.isPreferred,
        }
      : { name: parsed.name, isPreferred: parsed.isPreferred };
    out.set(parsed.gid, entry);
  }

  return out;
};

type Admin1Row = { cc: string; code: string; name: string; gid: number };
type CountryRow = { cc: string; name: string; gid: number };

const readAdmin1 = async (): Promise<Admin1Row[]> => {
  const rows: Admin1Row[] = [];
  for (const line of await readLines(`${DUMP_DIR}/admin1CodesASCII.txt`)) {
    const f = line.split("\t");
    if (f.length < 4) continue;
    const [cc, code] = f[0].split(".");
    const gid = Number(f[3]);
    const name = sanitizeName(f[1] ?? "");
    if (!cc || !code || !name || !Number.isFinite(gid)) continue;
    rows.push({ cc, code, name, gid });
  }
  return rows;
};

const readCountries = async (): Promise<CountryRow[]> => {
  const rows: CountryRow[] = [];
  for (const line of await readLines(`${DUMP_DIR}/countryInfo.txt`)) {
    if (line.startsWith("#") || !line.trim()) continue;
    const f = line.split("\t");
    if (f.length < 17) continue;
    const gid = Number(f[16]);
    const name = sanitizeName(f[4] ?? "");
    if (!f[0] || !name || !Number.isFinite(gid)) continue;
    rows.push({ cc: f[0], name, gid });
  }
  return rows;
};

const build = async (
  outPath: string,
  cityLimit: number | null,
  version: string,
  cities: ParsedCity[],
  admin1Rows: Admin1Row[],
  countryRows: CountryRow[],
  localized: LocalizedMap,
  terrains: Map<number, CityTerrain>
) => {
  await $`rm -f ${outPath}`;
  const db = new Database(outPath, { create: true });
  createSchema(db);

  const selected = cityLimit === null ? cities : cities.slice(0, cityLimit);
  const nameFor = (gid: number, lang: CityLang) => localized.get(gid)?.[lang]?.name ?? null;

  const insertTz = db.prepare<{ id: number }, [string]>(
    "INSERT INTO tz(name) VALUES (?) RETURNING id"
  );
  const insertCountry = db.prepare(
    "INSERT INTO country(cc, name, name_ar, name_ur, name_ms) VALUES (?, ?, ?, ?, ?)"
  );
  const insertAdmin1 = db.prepare(
    "INSERT INTO admin1(cc, code, name, name_ar, name_ur, name_ms) VALUES (?, ?, ?, ?, ?, ?)"
  );
  const insertCity = db.prepare(
    "INSERT INTO city(gid, name, ascii, lat, lng, cc, admin1, pop, tz_id, terrain) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const insertCityName = db.prepare("INSERT INTO city_name(gid, lang, name) VALUES (?, ?, ?)");
  const insertFts = db.prepare("INSERT INTO city_fts(name, gid) VALUES (?, ?)");
  const insertMeta = db.prepare("INSERT INTO meta(key, value) VALUES (?, ?)");

  const tzIds = new Map<string, number>();
  const timezoneId = (name: string): number => {
    const existing = tzIds.get(name);
    if (existing !== undefined) return existing;

    const id = insertTz.get(name)!.id;
    tzIds.set(name, id);
    return id;
  };

  // Countries a selected city belongs to; the rest would be dead rows in the seed.
  const usedCountries = new Set(selected.map((c) => c.countryCode));

  db.transaction(() => {
    for (const r of countryRows) {
      if (!usedCountries.has(r.cc)) continue;
      insertCountry.run(
        r.cc,
        r.name,
        nameFor(r.gid, "ar"),
        nameFor(r.gid, "ur"),
        nameFor(r.gid, "ms")
      );
    }
    for (const r of admin1Rows) {
      if (!usedCountries.has(r.cc)) continue;
      insertAdmin1.run(
        r.cc,
        r.code,
        r.name,
        nameFor(r.gid, "ar"),
        nameFor(r.gid, "ur"),
        nameFor(r.gid, "ms")
      );
    }

    for (const c of selected) {
      insertCity.run(
        c.gid,
        c.name,
        c.ascii,
        c.latitude,
        c.longitude,
        c.countryCode,
        c.admin1Code,
        c.population,
        timezoneId(c.timezone),
        terrains.get(c.gid)?.terrain ?? null
      );
      insertFts.run(c.name, c.gid);
      if (c.ascii) insertFts.run(c.ascii, c.gid);

      for (const lang of CITY_LANGS) {
        const name = nameFor(c.gid, lang);
        if (!name) continue;
        insertCityName.run(c.gid, lang, name);
        insertFts.run(name, c.gid);
      }
    }

    insertMeta.run("tier", cityLimit === null ? "full" : "seed");
    insertMeta.run(CITIES_META_KEY.VERSION, version);
    insertMeta.run("city_count", String(selected.length));
  })();

  db.run("VACUUM");
  const localizedCount = db.query<{ n: number }, []>("SELECT count(*) AS n FROM city_name").get()!
    .n;
  db.close();

  console.log(`${outPath}: ${selected.length} cities, ${localizedCount} localized names`);
  const chosen = selected.map((c) => terrains.get(c.gid)!);
  const terrainNames = chosen.map((t) => terrainName(t.terrain));
  console.log("  terrain:", countBy(terrainNames));
  console.log("  decided by:", countBy(chosen.map((t) => t.source)));
};

await ensureDumps();

console.log("parsing cities");
const cities = (await readLines(`${DUMP_DIR}/cities5000.txt`))
  .map(parseCityLine)
  .filter((c): c is ParsedCity => c !== null)
  .sort((a, b) => b.population - a.population);

const admin1Rows = await readAdmin1();
const countryRows = await readCountries();

await ensureTerrainInputs();
console.log("computing terrain");
const terrains = computeTerrains(cities);
writeTerrainTable(cities, terrains);
const noTerrain = [...terrains.values()].filter((t) => t.source === TERRAIN_SOURCE.NONE).length;
console.log(`terrain for ${terrains.size} cities, ${noTerrain} unknown`);

console.log("collecting localized names");
const localized = await collectLocalizedNames(
  new Set<number>([
    ...cities.map((c) => c.gid),
    ...admin1Rows.map((r) => r.gid),
    ...countryRows.map((r) => r.gid),
  ])
);

await build(
  SEED_DB_PATH,
  SEED_CITY_COUNT,
  PACK_VERSION,
  cities,
  admin1Rows,
  countryRows,
  localized,
  terrains
);
await build(FULL_DB_PATH, null, PACK_VERSION, cities, admin1Rows, countryRows, localized, terrains);
await $`gzip -9kf ${FULL_DB_PATH}`;

console.log(`\nversion ${PACK_VERSION}`);
console.log(`set CITIES_PACK_VERSION in src/constants/Cities.ts to "${PACK_VERSION}"`);
console.log(`upload ${FULL_DB_PATH}.gz to cdn.nedaa.dev/cities/${PACK_VERSION}/cities.db.gz`);
console.log("serve it with Content-Encoding: gzip, or SQLite cannot open the download");

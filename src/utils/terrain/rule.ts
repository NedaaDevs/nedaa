// Chooses a city's terrain from its height, sea distance, landform and climate.
// Build-only: the cities build runs it; the app reads the stored value.
import { TERRAIN, type Terrain } from "@/constants/Terrain";

const MAKKAH_GID = 104515;
const MADINAH_GID = 109223;

/** Landform classes of USGS World Terrestrial Ecosystems 2020. */
export const LANDFORM = {
  PLAINS: "Plains",
  HILLS: "Hills",
  MOUNTAINS: "Mountains",
  TABLELANDS: "Tablelands",
} as const;
export type Landform = (typeof LANDFORM)[keyof typeof LANDFORM];

export const toLandform = (value: string): Landform | null =>
  (Object.values(LANDFORM) as string[]).includes(value) ? (value as Landform) : null;

/** The cut-offs, in kilometres and metres. */
export const TERRAIN_RULE = {
  /** On or within this distance of the sea is coast. */
  COAST_KM: 15,
  /** Mountain land this high or higher; lower is a foothill city. */
  MOUNTAIN_LAND_M: 700,
  /** A tableland this high or higher reads as mountains. */
  TABLELAND_M: 2000,
  /** Where the landform has no value, this height alone is mountains. */
  HEIGHT_ONLY_M: 1500,
} as const;

/** Which input decided a city's terrain. */
export const TERRAIN_SOURCE = {
  CUSTOM: "custom",
  COAST: "coast",
  LANDFORM: "landform",
  HEIGHT: "height",
  CLIMATE: "climate",
  NONE: "none",
} as const;
export type TerrainSource = (typeof TERRAIN_SOURCE)[keyof typeof TERRAIN_SOURCE];

// The map's values 1–30, in the order of Beck et al. (2023)'s legend.
const KOPPEN_CODES = [
  "Af",
  "Am",
  "Aw",
  "BWh",
  "BWk",
  "BSh",
  "BSk",
  "Csa",
  "Csb",
  "Csc",
  "Cwa",
  "Cwb",
  "Cwc",
  "Cfa",
  "Cfb",
  "Cfc",
  "Dsa",
  "Dsb",
  "Dsc",
  "Dsd",
  "Dwa",
  "Dwb",
  "Dwc",
  "Dwd",
  "Dfa",
  "Dfb",
  "Dfc",
  "Dfd",
  "ET",
  "EF",
] as const;
export type KoppenCode = (typeof KOPPEN_CODES)[number];

/** A Köppen-Geiger map value as its class; 0 is the sea. */
export const koppenCode = (value: number): KoppenCode | null => KOPPEN_CODES[value - 1] ?? null;

// Cold-winter classes with a hot summer read as farmland, not snow.
const HOT_SUMMER_COLD: readonly KoppenCode[] = ["Dsa", "Dwa", "Dfa"];

export const climateTerrain = (code: KoppenCode): Terrain => {
  if (code.startsWith("A")) return TERRAIN.TROPICS;
  // Hot steppe is farmland; cold steppe and every desert are dry land.
  if (code === "BSh") return TERRAIN.GREEN;
  if (code.startsWith("B")) return TERRAIN.DESERT;
  if (code.startsWith("C")) return TERRAIN.GREEN;
  if (HOT_SUMMER_COLD.includes(code)) return TERRAIN.GREEN;
  return TERRAIN.SNOW;
};

export type TerrainInputs = {
  gid: number;
  /** GeoNames `dem`, in metres; null where it has none. */
  demM: number | null;
  /** To the Natural Earth coastline; null when none lies within the search. */
  coastKm: number | null;
  landform: Landform | null;
  climate: KoppenCode | null;
};

export type TerrainChoice = { terrain: Terrain | null; source: TerrainSource };

const isMountainLand = (landform: Landform | null, demM: number): boolean => {
  if (landform === LANDFORM.MOUNTAINS) return demM >= TERRAIN_RULE.MOUNTAIN_LAND_M;
  if (landform === LANDFORM.TABLELANDS) return demM >= TERRAIN_RULE.TABLELAND_M;
  return false;
};

/** The first rule that matches wins. */
export const classifyTerrain = (inputs: TerrainInputs): TerrainChoice => {
  const { gid, coastKm, landform, climate } = inputs;
  const demM = inputs.demM ?? 0;

  if (gid === MAKKAH_GID) return { terrain: TERRAIN.MAKKAH, source: TERRAIN_SOURCE.CUSTOM };
  if (gid === MADINAH_GID) return { terrain: TERRAIN.MADINAH, source: TERRAIN_SOURCE.CUSTOM };
  if (coastKm !== null && coastKm <= TERRAIN_RULE.COAST_KM) {
    return { terrain: TERRAIN.COAST, source: TERRAIN_SOURCE.COAST };
  }
  if (isMountainLand(landform, demM)) {
    return { terrain: TERRAIN.MOUNTAINS, source: TERRAIN_SOURCE.LANDFORM };
  }
  if (landform === null && demM >= TERRAIN_RULE.HEIGHT_ONLY_M) {
    return { terrain: TERRAIN.MOUNTAINS, source: TERRAIN_SOURCE.HEIGHT };
  }
  if (climate === null) return { terrain: null, source: TERRAIN_SOURCE.NONE };
  return { terrain: climateTerrain(climate), source: TERRAIN_SOURCE.CLIMATE };
};

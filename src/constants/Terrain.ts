// The landscape a place hero draws, stored per city as `city.terrain`.
// The numbers are stored values: one never changes meaning once a pack ships.
export const TERRAIN = {
  GREEN: 0,
  COAST: 1,
  TROPICS: 2,
  SNOW: 3,
  DESERT: 4,
  MOUNTAINS: 5,
  MAKKAH: 6,
  MADINAH: 7,
} as const;
export type Terrain = (typeof TERRAIN)[keyof typeof TERRAIN];

const TERRAIN_VALUES: readonly number[] = Object.values(TERRAIN);

/** A stored value read back as a terrain; anything else is unknown. */
export const toTerrain = (value: unknown): Terrain | null =>
  typeof value === "number" && TERRAIN_VALUES.includes(value) ? (value as Terrain) : null;

/** A device more than this far from the nearest city shows no landscape. */
export const TERRAIN_NEAREST_CITY_KM = 50;

/** What a place's terrain is looked up by: a chosen city or a point. */
export const TERRAIN_QUERY = { CITY: "city", POINT: "point" } as const;

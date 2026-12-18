/**
 * Artifact version of the cities pack, matching its `meta.version` row and its CDN
 * path. Bump to v2, v3, … with every upload — `bun run build:cities` prints the value
 * and the path to use.
 */
export const CITIES_PACK_VERSION = "v2" as const;

/** Keys of a cities database's `meta` table, shared with its build. */
export const CITIES_META_KEY = { VERSION: "version" } as const;

export const CITIES_CDN_BASE = "https://cdn.nedaa.dev/cities" as const;

/** Compressed size of the full pack, disclosed to the user before any download starts. */
export const CITIES_PACK_BYTES = 6_116_000;

export const CITIES_SEED_CITY_COUNT = 2500;
export const CITIES_FULL_CITY_COUNT = 69537;

/**
 * Latitude degrees searched around a point when resolving the nearest city. The window
 * doubles until a city is found or the maximum is passed, so a rural coordinate still
 * resolves without every lookup scanning a continent.
 */
export const NEAREST_CITY_INITIAL_DEGREES = 0.75;
export const NEAREST_CITY_MAX_DEGREES = 6;

/** What is wrong with a typed coordinate, said under its field. */
export const COORDINATE_ERROR = {
  NOT_A_NUMBER: "notANumber",
  OUT_OF_RANGE: "outOfRange",
} as const;
export type CoordinateError = (typeof COORDINATE_ERROR)[keyof typeof COORDINATE_ERROR];

/** Why a typed coordinate is not one yet. */
export const COORDINATE_PROBLEM = {
  /** Empty, or a number part-way typed: no error is shown. */
  INCOMPLETE: "incomplete",
  ...COORDINATE_ERROR,
} as const;
export type CoordinateProblem = (typeof COORDINATE_PROBLEM)[keyof typeof COORDINATE_PROBLEM];

/** Where a city search stands for the text in the field. */
export const CITY_SEARCH_STATUS = {
  /** Nothing typed. */
  IDLE: "idle",
  SEARCHING: "searching",
  DONE: "done",
  /** The cities database threw. */
  FAILED: "failed",
} as const;
export type CitySearchStatus = (typeof CITY_SEARCH_STATUS)[keyof typeof CITY_SEARCH_STATUS];

/**
 * Latin spellings people type, each with the spelling the cities database stores. The
 * database indexes one name per language, so these match nothing on their own.
 */
export const CITY_SPELLINGS = {
  mecca: "makkah",
  medina: "madinah",
  jidda: "jeddah",
  quds: "jerusalem",
  kerbala: "karbala",
  marrakech: "marrakesh",
  fez: "fes",
  bombay: "mumbai",
  calcutta: "kolkata",
  dacca: "dhaka",
  jogjakarta: "yogyakarta",
} as const;

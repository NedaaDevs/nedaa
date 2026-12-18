import type { LogEventSpec } from "@/constants/LogEvents";
import { FIX_SOURCE, LOCATION_FAILURE, TIMES_PLACE } from "@/constants/Location";
import { LocationMode } from "@/enums/location";

// Types only from LogEvents.ts, which imports this file: a value import would
// run before LOG_AREA is set. `satisfies` still checks every literal.

/** The API routes the client names in its lines; a path never appears. */
export const API_ROUTE = {
  PRAYER_TIMES: "prayer_times",
  PROVIDERS: "providers",
  REVERSE_GEOCODE: "reverse_geocode",
  QURAN_MANIFEST: "quran_manifest",
  ATHKAR_RECITERS: "athkar_reciters",
  ATHKAR_RECITER_MANIFEST: "athkar_reciter_manifest",
  OTHER: "other",
} as const;
export type ApiRoute = (typeof API_ROUTE)[keyof typeof API_ROUTE];

/** Why an API request gave no answer. */
export const API_FAILURE = {
  /** `EXPO_PUBLIC_API_URL` is empty, so nothing was sent. */
  NOT_CONFIGURED: "not_configured",
  NETWORK: "network",
  TIMEOUT: "timeout",
  /** The server answered with a status outside 2xx. */
  HTTP: "http",
  UNKNOWN: "unknown",
} as const;
export type ApiFailure = (typeof API_FAILURE)[keyof typeof API_FAILURE];

/** Which library reads the device position. */
export const LOCATION_PROVIDER = {
  /** Huawei Location Kit. */
  HMS: "hms",
  /** expo-location: Core Location on iOS, Android's provider elsewhere. */
  SYSTEM: "system",
} as const;
export type LocationProviderName = (typeof LOCATION_PROVIDER)[keyof typeof LOCATION_PROVIDER];

/** The system's answer to the location permission request. */
export const PERMISSION_ANSWER = {
  GRANTED: "granted",
  DENIED: "denied",
  /** Denied, and the system will not ask again. */
  BLOCKED: "blocked",
  /** The request threw. */
  FAILED: "failed",
} as const;
export type PermissionAnswer = (typeof PERMISSION_ANSWER)[keyof typeof PERMISSION_ANSWER];

/** The location precision the permission allows. */
export const PERMISSION_PRECISION = {
  PRECISE: "precise",
  APPROXIMATE: "approximate",
  NONE: "none",
  /** The system did not say. */
  UNKNOWN: "unknown",
} as const;
export type PermissionPrecision = (typeof PERMISSION_PRECISION)[keyof typeof PERMISSION_PRECISION];

/** A fix's accuracy radius, in bands; the radius itself is not written. */
export const ACCURACY_CLASS = {
  /** Within 100 m. */
  FINE: "fine",
  /** Within 3 km. */
  COARSE: "coarse",
  /** Wider than 3 km. */
  ROUGH: "rough",
  /** The provider gave no radius. */
  UNKNOWN: "unknown",
} as const;
export type AccuracyClass = (typeof ACCURACY_CLASS)[keyof typeof ACCURACY_CLASS];

/** Whether the saved location record was there to restore. */
export const RESTORED_RECORD = {
  FOUND: "found",
  /** First launch, or a record the store could not read. */
  NONE: "none",
} as const;
export type RestoredRecord = (typeof RESTORED_RECORD)[keyof typeof RESTORED_RECORD];

/** Why a saved record restored to the default place. */
export const PLACE_LOST = {
  /** The record holds no place details, so the default place's stand in. */
  NO_DETAILS: "no_details",
  /** The record is in chosen-city mode with no city. */
  NO_CHOSEN_CITY: "no_chosen_city",
} as const;
export type PlaceLost = (typeof PLACE_LOST)[keyof typeof PLACE_LOST];

/** Where the prayer times on screen came from after a load. */
export const TIMES_SOURCE = {
  /** Read from the stored days; nothing was fetched. */
  STORED: "stored",
  /** Fetched and stored by this load. */
  FETCHED: "fetched",
  /** A best-effort fetch failed; the stored days stand. */
  KEPT: "kept",
} as const;
export type TimesSource = (typeof TIMES_SOURCE)[keyof typeof TIMES_SOURCE];

/** The part of a year's prayer-times fetch that failed. */
export const TIMES_STAGE = { FETCH: "fetch", STORE: "store" } as const;
export type TimesStage = (typeof TIMES_STAGE)[keyof typeof TIMES_STAGE];

/** The store work whose device place failed. */
export const LOCATION_UPDATE_STEP = {
  /** The first read and naming of the device place. */
  INIT: "init",
  /** A later read of the device place. */
  UPDATE: "update",
} as const;
export type LocationUpdateStep = (typeof LOCATION_UPDATE_STEP)[keyof typeof LOCATION_UPDATE_STEP];

/** What the user pressed on the city-change offer. */
export const OFFER_ANSWER = {
  UPDATE: "update",
  KEEP: "keep",
  DONT_ASK: "dont_ask",
  CLOSE: "close",
  CHOOSE_CITY: "choose_city",
} as const;
export type OfferAnswer = (typeof OFFER_ANSWER)[keyof typeof OFFER_ANSWER];

export const PLACE_TIMES_EVENT = {
  /** An API request that got a 2xx answer, and how long it took. */
  API_RESPONSE: {
    name: "api.response",
    area: "app",
    level: "INFO",
    fields: { route: API_ROUTE, status: "number", ms: "number" },
  },
  /** An API request with no usable answer; `status` is 0 when none came. */
  API_FAILED: {
    name: "api.failed",
    area: "app",
    level: "WARN",
    fields: { route: API_ROUTE, status: "number", ms: "number", reason: API_FAILURE },
  },
  LOCATION_PERMISSION_ANSWERED: {
    name: "location.permission_answered",
    area: "app",
    level: "INFO",
    fields: {
      answer: PERMISSION_ANSWER,
      precision: PERMISSION_PRECISION,
      provider: LOCATION_PROVIDER,
    },
  },
  /** A device position read that gave a position. */
  LOCATION_FIX: {
    name: "location.fix",
    area: "app",
    level: "INFO",
    fields: { provider: LOCATION_PROVIDER, source: FIX_SOURCE, accuracy: ACCURACY_CLASS },
  },
  /** A device position read with no position; a refused permission is not one. */
  LOCATION_FIX_FAILED: {
    name: "location.fix_failed",
    area: "app",
    level: "ERROR",
    fields: { provider: LOCATION_PROVIDER, failure: LOCATION_FAILURE },
  },
  /** The store could not read or name the device place; the error is attached. */
  LOCATION_UPDATE_FAILED: {
    name: "location.update_failed",
    area: "app",
    level: "ERROR",
    fields: { step: LOCATION_UPDATE_STEP, failure: LOCATION_FAILURE },
  },
  /** The saved location record as the store read it at launch. */
  LOCATION_RESTORED: {
    name: "location.restored",
    area: "app",
    level: "INFO",
    fields: { record: RESTORED_RECORD, mode: LocationMode, verified: "boolean" },
  },
  /** A saved record that restored to the default place. */
  LOCATION_PLACE_LOST: {
    name: "location.place_lost",
    area: "app",
    level: "WARN",
    fields: { reason: PLACE_LOST },
  },
  LOCATION_OFFER_ANSWERED: {
    name: "location.offer_answered",
    area: "app",
    level: "INFO",
    fields: { answer: OFFER_ANSWER },
  },
  /** What a finished prayer-times load left on screen. */
  TIMES_SHOWN: {
    name: "times.shown",
    area: "app",
    level: "INFO",
    fields: { source: TIMES_SOURCE, place: TIMES_PLACE, today: "boolean" },
  },
  /** One year's fetch or store failed; `current_year` false: the adjacent one. */
  TIMES_FETCH_FAILED: {
    name: "times.fetch_failed",
    area: "app",
    level: "ERROR",
    fields: { stage: TIMES_STAGE, current_year: "boolean" },
  },
  /** A load that threw; the store shows its error state. */
  TIMES_LOAD_FAILED: {
    name: "times.load_failed",
    area: "app",
    level: "ERROR",
    fields: {},
  },
} as const satisfies Record<string, LogEventSpec>;

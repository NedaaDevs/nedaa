import type { StorageValue } from "zustand/middleware";

import type { AppState } from "@/types/app";

/** kv-store keys older builds wrote; they classify the install. */
export const PRIOR_STATE_KEY = {
  APP: "app-storage",
  LOCATION: "location-storage",
  SESSION_COUNT: "review_app_sessions",
  SESSION_VERSION: "review_app_sessions_version",
} as const;

export type PriorStateKey = (typeof PRIOR_STATE_KEY)[keyof typeof PRIOR_STATE_KEY];

/** App-state field that only recording builds persist. */
export const UPGRADE_PATH_FIELD: keyof AppState = "upgradePath";

/** App-state field that is false once setup is finished. */
export const FIRST_RUN_FIELD: keyof AppState = "isFirstRun";

/** Field of a zustand persist entry that holds the state. */
export const PERSIST_STATE_FIELD: keyof StorageValue<unknown> = "state";

/** kv-store key of the first-version record. */
export const FIRST_VERSION_KEY = "first_version_record";

/** Name of the record's section in the diagnostic report. */
export const FIRST_VERSION_REPORT_SECTION = "first-version-record";

/** Layout version of the stored record. */
export const FIRST_VERSION_SCHEMA = 1;

/** What the record key holds. */
export const STORED_RECORD = {
  ABSENT: "absent",
  /** Present but unreadable, or of an older schema. */
  CORRUPT: "corrupt",
  /** From a later build (schema or start origin); left untouched. */
  NEWER: "newer",
  VALID: "valid",
} as const;

/** How the start of the record was established. */
export const FIRST_VERSION_ORIGIN = {
  /** No earlier state on the device: the running version is the first. */
  NEW_INSTALL: "new_install",
  /** State from a build without the record: an earlier major ran first. */
  UPGRADE: "upgrade",
  /** A recording build ran, but the record is missing or unreadable. */
  UNKNOWN: "unknown",
} as const;

export type FirstVersionOrigin = (typeof FIRST_VERSION_ORIGIN)[keyof typeof FIRST_VERSION_ORIGIN];

/** Where an estimated date comes from. */
export const ESTIMATE_SOURCE = {
  /** Android's first install time; iOS's Documents folder creation. */
  INSTALL_TIME: "install_time",
} as const;

export type EstimateSource = (typeof ESTIMATE_SOURCE)[keyof typeof ESTIMATE_SOURCE];

/** The major before the record; assumed when no earlier version is stored. */
export const PRE_RECORD_MAJOR = 2;

/** The first major that writes the record. */
export const RECORDING_SINCE_MAJOR = 3;

import {
  ESTIMATE_SOURCE,
  FIRST_RUN_FIELD,
  FIRST_VERSION_ORIGIN,
  FIRST_VERSION_SCHEMA,
  PERSIST_STATE_FIELD,
  PRE_RECORD_MAJOR,
  PRIOR_STATE_KEY,
  RECORDING_SINCE_MAJOR,
  STORED_RECORD,
  UPGRADE_PATH_FIELD,
} from "@/constants/FirstVersion";
import type {
  EstimatedDate,
  FirstVersionRecord,
  FirstVersionStart,
  MajorRow,
  PriorStateSnapshot,
} from "@/types/firstVersion";

export type FirstVersionInputs = {
  /** The stored record, raw. */
  stored: string | null;
  prior: PriorStateSnapshot;
  runningVersion: string;
  now: Date;
};

export type StoredRecord =
  | { readonly status: typeof STORED_RECORD.ABSENT }
  | { readonly status: typeof STORED_RECORD.CORRUPT }
  | { readonly status: typeof STORED_RECORD.NEWER }
  | { readonly status: typeof STORED_RECORD.VALID; readonly record: FirstVersionRecord };

/** The leading number of a dotted version, or null when there is none. */
const parseMajor = (version: string): number | null => {
  const major = Number.parseInt(version.split(".")[0] ?? "", 10);
  return Number.isInteger(major) && major >= 0 ? major : null;
};

const parseJson = (raw: string | null): unknown => {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number";

const isMajorRow = (value: unknown): value is MajorRow =>
  isObject(value) &&
  isNumber(value.major) &&
  isString(value.version) &&
  isString(value.firstSeenAt);

const isEstimate = (value: unknown): value is EstimatedDate =>
  isObject(value) && isString(value.estimatedAt) && value.source === ESTIMATE_SOURCE.INSTALL_TIME;

const isStart = (value: unknown): value is FirstVersionStart => {
  if (!isObject(value)) return false;
  switch (value.origin) {
    case FIRST_VERSION_ORIGIN.NEW_INSTALL:
      return isNumber(value.major) && isString(value.version);
    case FIRST_VERSION_ORIGIN.UPGRADE:
      return (
        isNumber(value.major) &&
        (value.lastPriorVersion === null || isString(value.lastPriorVersion)) &&
        typeof value.setupCompleted === "boolean" &&
        (value.estimatedStart === null || isEstimate(value.estimatedStart))
      );
    case FIRST_VERSION_ORIGIN.UNKNOWN:
      return true;
    default:
      return false;
  }
};

const KNOWN_ORIGINS: readonly unknown[] = Object.values(FIRST_VERSION_ORIGIN);
const KNOWN_SOURCES: readonly unknown[] = Object.values(ESTIMATE_SOURCE);

const isUnknownTo = (known: readonly unknown[], value: unknown): boolean =>
  isString(value) && !known.includes(value);

/** A later schema, or this schema with an origin or source this build lacks. */
const isFromNewerBuild = (value: unknown): boolean => {
  if (!isObject(value) || !isNumber(value.schema)) return false;
  if (value.schema > FIRST_VERSION_SCHEMA) return true;
  if (value.schema !== FIRST_VERSION_SCHEMA || !isObject(value.start)) return false;
  const { origin, estimatedStart } = value.start;
  return (
    isUnknownTo(KNOWN_ORIGINS, origin) ||
    (isObject(estimatedStart) && isUnknownTo(KNOWN_SOURCES, estimatedStart.source))
  );
};

/** What the record key holds, telling an unreadable value from a newer one. */
export const readStoredRecord = (raw: string | null): StoredRecord => {
  if (raw === null) return { status: STORED_RECORD.ABSENT };
  const value = parseJson(raw);
  if (isFromNewerBuild(value)) return { status: STORED_RECORD.NEWER };
  const record = toRecord(value);
  return record === null
    ? { status: STORED_RECORD.CORRUPT }
    : { status: STORED_RECORD.VALID, record };
};

/** The stored record, or null when absent, unreadable or newer. */
export const parseFirstVersionRecord = (raw: string | null): FirstVersionRecord | null => {
  const stored = readStoredRecord(raw);
  return stored.status === STORED_RECORD.VALID ? stored.record : null;
};

const toRecord = (value: unknown): FirstVersionRecord | null => {
  if (
    isObject(value) &&
    value.schema === FIRST_VERSION_SCHEMA &&
    isStart(value.start) &&
    isString(value.recordedAt) &&
    Array.isArray(value.majors) &&
    value.majors.every(isMajorRow)
  ) {
    return {
      schema: FIRST_VERSION_SCHEMA,
      start: value.start,
      recordedAt: value.recordedAt,
      majors: value.majors,
    };
  }
  return null;
};

/** The `state` object of a zustand persist entry. */
const persistedState = (raw: string | null): Record<string, unknown> | null => {
  const value = parseJson(raw);
  const state = isObject(value) ? value[PERSIST_STATE_FIELD] : null;
  return isObject(state) ? state : null;
};

/** A recording build ran: its session version or app state is stored. */
const recordingBuildRan = (prior: PriorStateSnapshot): boolean => {
  const sessionVersion = prior[PRIOR_STATE_KEY.SESSION_VERSION];
  const sessionMajor = sessionVersion === null ? null : parseMajor(sessionVersion);
  const appState = persistedState(prior[PRIOR_STATE_KEY.APP]);
  return (
    (sessionMajor !== null && sessionMajor >= RECORDING_SINCE_MAJOR) ||
    (appState !== null && UPGRADE_PATH_FIELD in appState)
  );
};

const hasPriorState = (prior: PriorStateSnapshot): boolean =>
  Object.values(prior).some((value) => value !== null);

const decideStart = (
  { prior, runningVersion }: FirstVersionInputs,
  runningMajor: number,
  corrupt: boolean
): FirstVersionStart => {
  if (corrupt || recordingBuildRan(prior)) return { origin: FIRST_VERSION_ORIGIN.UNKNOWN };
  if (!hasPriorState(prior)) {
    return {
      origin: FIRST_VERSION_ORIGIN.NEW_INSTALL,
      major: runningMajor,
      version: runningVersion,
    };
  }

  const lastPriorVersion = prior[PRIOR_STATE_KEY.SESSION_VERSION];
  const priorMajor = lastPriorVersion === null ? null : parseMajor(lastPriorVersion);
  return {
    origin: FIRST_VERSION_ORIGIN.UPGRADE,
    major: priorMajor ?? PRE_RECORD_MAJOR,
    lastPriorVersion: priorMajor === null ? null : lastPriorVersion,
    setupCompleted: persistedState(prior[PRIOR_STATE_KEY.APP])?.[FIRST_RUN_FIELD] === false,
    estimatedStart: null,
  };
};

/** The record to store, or null; after the start, only new majors' rows. */
export const decideFirstVersionRecord = (inputs: FirstVersionInputs): FirstVersionRecord | null => {
  const runningMajor = parseMajor(inputs.runningVersion);
  if (runningMajor === null) return null;

  const row: MajorRow = {
    major: runningMajor,
    version: inputs.runningVersion,
    firstSeenAt: inputs.now.toISOString(),
  };
  const stored = readStoredRecord(inputs.stored);

  if (stored.status === STORED_RECORD.NEWER) return null;
  if (stored.status === STORED_RECORD.VALID) {
    const { record } = stored;
    return record.majors.some((seen) => seen.major === runningMajor)
      ? null
      : { ...record, majors: [...record.majors, row] };
  }

  return {
    schema: FIRST_VERSION_SCHEMA,
    start: decideStart(inputs, runningMajor, stored.status === STORED_RECORD.CORRUPT),
    recordedAt: inputs.now.toISOString(),
    majors: [row],
  };
};

/** An upgrade whose estimated start is still empty. */
export const needsEstimatedStart = (record: FirstVersionRecord): boolean =>
  record.start.origin === FIRST_VERSION_ORIGIN.UPGRADE && record.start.estimatedStart === null;

/** An upgrade with its estimate filled; null when there is nothing to fill. */
export const withEstimatedStart = (
  record: FirstVersionRecord,
  installedAt: Date | null
): FirstVersionRecord | null => {
  const { start } = record;
  if (
    !needsEstimatedStart(record) ||
    start.origin !== FIRST_VERSION_ORIGIN.UPGRADE ||
    installedAt === null ||
    !(installedAt < new Date(record.recordedAt))
  ) {
    return null;
  }
  const estimatedStart: EstimatedDate = {
    estimatedAt: installedAt.toISOString(),
    source: ESTIMATE_SOURCE.INSTALL_TIME,
  };
  return { ...record, start: { ...start, estimatedStart } };
};

const describeStart = (start: FirstVersionStart): string => {
  switch (start.origin) {
    case FIRST_VERSION_ORIGIN.NEW_INSTALL:
      return `start: new install on ${start.version}`;
    case FIRST_VERSION_ORIGIN.UPGRADE: {
      const last =
        start.lastPriorVersion === null ? "last unknown" : `last ${start.lastPriorVersion}`;
      const setup = start.setupCompleted ? "setup completed" : "setup not completed";
      return `start: upgrade from ${start.major} (${last}, ${setup})`;
    }
    case FIRST_VERSION_ORIGIN.UNKNOWN:
      return "start: unknown";
    default: {
      const unhandled: never = start;
      throw new Error(`unhandled start: ${JSON.stringify(unhandled)}`);
    }
  }
};

/** The stored record as diagnostic report lines. */
export const formatFirstVersionRecord = (raw: string | null): string => {
  const stored = readStoredRecord(raw);
  switch (stored.status) {
    case STORED_RECORD.ABSENT:
      return "(no record)";
    case STORED_RECORD.CORRUPT:
      return "(unreadable record)";
    case STORED_RECORD.NEWER:
      return "(record from a newer build)";
    case STORED_RECORD.VALID:
      break;
    default: {
      const unhandled: never = stored;
      throw new Error(`unhandled stored record: ${JSON.stringify(unhandled)}`);
    }
  }
  const { start, recordedAt, majors } = stored.record;
  const estimate =
    start.origin === FIRST_VERSION_ORIGIN.UPGRADE && start.estimatedStart !== null
      ? [
          `estimated start (UTC): ${start.estimatedStart.estimatedAt} (${start.estimatedStart.source})`,
        ]
      : [];
  return [
    describeStart(start),
    `recorded (UTC): ${recordedAt} (exact)`,
    ...estimate,
    ...majors.map((row) => `major ${row.major}: ${row.version} since (UTC) ${row.firstSeenAt}`),
  ].join("\n");
};

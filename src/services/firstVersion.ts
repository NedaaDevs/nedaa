import * as Application from "expo-application";
import Storage from "expo-sqlite/kv-store";

import {
  FIRST_VERSION_KEY,
  FIRST_VERSION_ORIGIN,
  FIRST_VERSION_REPORT_SECTION,
  PRIOR_STATE_KEY,
  type FirstVersionOrigin,
} from "@/constants/FirstVersion";
import type { EstimatedDate, FirstVersionRecord, PriorStateSnapshot } from "@/types/firstVersion";
import { AppLogger } from "@/utils/appLogger";
import {
  decideFirstVersionRecord,
  formatFirstVersionRecord,
  needsEstimatedStart,
  parseFirstVersionRecord,
  withEstimatedStart,
} from "@/utils/firstVersionRecord";

const log = AppLogger.create("first-version");
const TAG = "Record";

AppLogger.registerReportSection(FIRST_VERSION_REPORT_SECTION, async () =>
  formatFirstVersionRecord(Storage.getItemSync(FIRST_VERSION_KEY))
);

const readPriorState = (): PriorStateSnapshot => ({
  [PRIOR_STATE_KEY.APP]: Storage.getItemSync(PRIOR_STATE_KEY.APP),
  [PRIOR_STATE_KEY.LOCATION]: Storage.getItemSync(PRIOR_STATE_KEY.LOCATION),
  [PRIOR_STATE_KEY.SESSION_COUNT]: Storage.getItemSync(PRIOR_STATE_KEY.SESSION_COUNT),
  [PRIOR_STATE_KEY.SESSION_VERSION]: Storage.getItemSync(PRIOR_STATE_KEY.SESSION_VERSION),
});

const asError = (error: unknown) => (error instanceof Error ? error : undefined);

const readInstallTime = async (): Promise<Date | null> => {
  try {
    return new Date(await Application.getInstallationTimeAsync());
  } catch (error) {
    log.w(TAG, `install time unavailable: ${String(error)}`);
    return null;
  }
};

/** Writes only if the key is unchanged since it was read. */
const writeIfUnchanged = (expected: string | null, record: FirstVersionRecord): boolean => {
  if (Storage.getItemSync(FIRST_VERSION_KEY) !== expected) {
    log.w(TAG, "record changed by another context; not written");
    return false;
  }
  Storage.setItemSync(FIRST_VERSION_KEY, JSON.stringify(record));
  return true;
};

/** Adds an upgrade's estimated start once the install time is known. */
const fillEstimatedStart = async (): Promise<void> => {
  const before = parseFirstVersionRecord(Storage.getItemSync(FIRST_VERSION_KEY));
  if (before === null || !needsEstimatedStart(before)) return;

  const installedAt = await readInstallTime();
  const raw = Storage.getItemSync(FIRST_VERSION_KEY);
  const current = parseFirstVersionRecord(raw);
  const filled = current === null ? null : withEstimatedStart(current, installedAt);
  if (filled !== null) writeIfUnchanged(raw, filled);
};

/** Stores the start before any await; later startup writes cannot reach it. */
export const recordFirstVersion = async (): Promise<void> => {
  try {
    const runningVersion = Application.nativeApplicationVersion;
    if (runningVersion === null) {
      log.w(TAG, "no app version reported; nothing recorded");
      return;
    }
    const stored = Storage.getItemSync(FIRST_VERSION_KEY);
    const prior = readPriorState();
    const next = decideFirstVersionRecord({ stored, prior, runningVersion, now: new Date() });
    if (next !== null && writeIfUnchanged(stored, next)) {
      const row = next.majors[next.majors.length - 1];
      log.i(
        TAG,
        parseFirstVersionRecord(stored) === null
          ? `recorded start ${next.start.origin} on ${row?.version}`
          : `added major ${row?.major} on ${row?.version}`
      );
    }
  } catch (error) {
    // Never thrown into startup; the next launch decides again.
    log.e(TAG, "first-version record not written", asError(error));
    return;
  }
  try {
    await fillEstimatedStart();
  } catch (error) {
    log.e(TAG, "estimated start not filled; retried next launch", asError(error));
  }
};

const readRecord = () => parseFirstVersionRecord(Storage.getItemSync(FIRST_VERSION_KEY));

/** The major this device started on; null when unrecorded or unknown. */
export const getStartMajor = (): number | null => {
  const start = readRecord()?.start;
  return start === undefined || start.origin === FIRST_VERSION_ORIGIN.UNKNOWN ? null : start.major;
};

/** How this device started, and when `major` first opened on it. */
export const getMajorHistory = (
  major: number
): { origin: FirstVersionOrigin; startMajor: number | null; since: string | null } | null => {
  const record = readRecord();
  if (record === null) return null;
  return {
    origin: record.start.origin,
    startMajor: record.start.origin === FIRST_VERSION_ORIGIN.UNKNOWN ? null : record.start.major,
    since: record.majors.find((row) => row.major === major)?.firstSeenAt ?? null,
  };
};

/** The record's exact date, and an upgrade's estimated start apart from it. */
export const getStartDates = (): {
  recordedAt: string;
  estimatedStart: EstimatedDate | null;
} | null => {
  const record = readRecord();
  if (record === null) return null;
  return {
    recordedAt: record.recordedAt,
    estimatedStart:
      record.start.origin === FIRST_VERSION_ORIGIN.UPGRADE ? record.start.estimatedStart : null,
  };
};

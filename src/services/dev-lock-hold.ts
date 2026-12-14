import { holdAlarmDbWriteLock } from "expo-alarm";

import { LOCK_HOLD_ACTION, LOCK_HOLD_MAX_SECONDS } from "@/constants/DevLockHold";
import { sharedDb } from "@/services/db";
import { waitWhileActive } from "@/utils/appForeground";
import {
  createLockHolder,
  isHoldSeconds,
  type LockHoldEnd,
  LockHoldStuckError,
} from "@/utils/lockHolder";

const BEGIN_WRITE = "BEGIN IMMEDIATE";
const ROLLBACK = "ROLLBACK";

/** Waits `ms`, or less if the app is or goes to the background. */
const waitInForeground = async (ms: number): Promise<LockHoldEnd> => ({
  cutShort: !(await waitWhileActive(ms)),
});

// Holds the write lock on the app's open nedaa.db connection, then rolls back.
// In-app sharedDb calls queue behind the hold; other processes get SQLITE_BUSY.
// Going to the background rolls back at once: iOS kills an app suspended
// with an App Group lock held.
export const holdPrayerDbWriteLock = async (seconds: number): Promise<LockHoldEnd> => {
  if (!isHoldSeconds(seconds)) {
    throw new Error(`seconds must be above 0 and at most ${LOCK_HOLD_MAX_SECONDS}`);
  }
  const outcome = await sharedDb.run(async (db) => {
    await db.execAsync(BEGIN_WRITE);
    const end = await waitInForeground(seconds * 1000);
    try {
      await db.execAsync(ROLLBACK);
      return { end };
    } catch (error) {
      return { end, rollbackError: error };
    }
  });
  // Writes after a failed rollback are lost either way. Leaving the connection
  // open only stops close() reporting writes as saved before rolling them back.
  if ("rollbackError" in outcome) throw new LockHoldStuckError(outcome.rollbackError, outcome.end);
  return outcome.end;
};

export const lockHolder = createLockHolder({
  [LOCK_HOLD_ACTION.ALARM_DB]: holdAlarmDbWriteLock,
  [LOCK_HOLD_ACTION.PRAYER_DB]: holdPrayerDbWriteLock,
});

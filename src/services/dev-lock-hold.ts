import { holdAlarmDbWriteLock } from "expo-alarm";

import { LOCK_HOLD_ACTION, LOCK_HOLD_MAX_SECONDS } from "@/constants/DevLockHold";
import { sharedDb } from "@/services/db";
import { createLockHolder, isHoldSeconds, LockHoldStuckError } from "@/utils/lockHolder";

const BEGIN_WRITE = "BEGIN IMMEDIATE";
const ROLLBACK = "ROLLBACK";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Holds the write lock on the app's open nedaa.db connection, then rolls back.
// In-app sharedDb calls queue behind the hold; other processes get SQLITE_BUSY.
export const holdPrayerDbWriteLock = async (seconds: number): Promise<void> => {
  if (!isHoldSeconds(seconds)) {
    throw new Error(`seconds must be above 0 and at most ${LOCK_HOLD_MAX_SECONDS}`);
  }
  const rollbackFailure = await sharedDb.run(async (db) => {
    await db.execAsync(BEGIN_WRITE);
    await wait(seconds * 1000);
    try {
      await db.execAsync(ROLLBACK);
      return null;
    } catch (error) {
      return { error };
    }
  });
  // Writes after a failed rollback are lost either way. Leaving the connection
  // open only stops close() reporting writes as saved before rolling them back.
  if (rollbackFailure) throw new LockHoldStuckError(rollbackFailure.error);
};

export const lockHolder = createLockHolder({
  [LOCK_HOLD_ACTION.ALARM_DB]: holdAlarmDbWriteLock,
  [LOCK_HOLD_ACTION.PRAYER_DB]: holdPrayerDbWriteLock,
});

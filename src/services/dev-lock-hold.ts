import { holdAlarmDbWriteLock } from "expo-alarm";

import { LOCK_HOLD_ACTION } from "@/constants/DevLockHold";
import { sharedDb } from "@/services/db";
import { createLockHolder } from "@/utils/lockHolder";

const BEGIN_WRITE = "BEGIN IMMEDIATE";
const ROLLBACK = "ROLLBACK";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Holds the write lock on the app's open nedaa.db connection, then rolls back.
// Every other access to nedaa.db queues behind the hold until it ends.
export const holdPrayerDbWriteLock = (seconds: number): Promise<void> =>
  sharedDb.run(async (db) => {
    await db.execAsync(BEGIN_WRITE);
    try {
      await wait(seconds * 1000);
    } finally {
      await db.execAsync(ROLLBACK);
    }
  });

export const lockHolder = createLockHolder({
  [LOCK_HOLD_ACTION.ALARM_DB]: holdAlarmDbWriteLock,
  [LOCK_HOLD_ACTION.PRAYER_DB]: holdPrayerDbWriteLock,
});

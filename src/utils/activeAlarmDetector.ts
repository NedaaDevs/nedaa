import * as ExpoAlarm from "expo-alarm";
import type { ScheduledAlarm } from "@/stores/alarm";
import { completeAndRescheduleAlarm } from "@/utils/alarmScheduler";
import {
  ACTIVE_ALARM_SOURCE,
  ALARM_DEFAULTS,
  ALARM_SCREEN_READ_TIMEOUT_MS,
  type ActiveAlarmSource,
} from "@/constants/Alarm";
import { alarmLog } from "@/utils/alarmReport";
import { runningQuietEnd } from "@/utils/emergencyQuiet";
import { withTimeout } from "@/utils/withTimeout";

/** The challenge read: its answer, or why it failed. */
type PendingRead = { pending: ExpoAlarm.PendingChallenge | null } | { failure: unknown };

export interface ActiveAlarmInfo {
  alarmId: string;
  alarmType: string;
  title: string;
  source: ActiveAlarmSource;
}

// One ending per stale alarm, shared by every check that finds it meanwhile.
const staleEndings = new Map<string, Promise<void>>();

const endStale = (alarmId: string): Promise<void> => {
  const running = staleEndings.get(alarmId);
  if (running) return running;
  const ending = completeAndRescheduleAlarm(alarmId, {
    outcome: ExpoAlarm.ALARM_OUTCOME.ABANDONED,
  })
    .then(() => alarmLog.i("Detector", `auto-completed stale alarm ${alarmId}`))
    .catch((e) => alarmLog.e("Detector", `stale alarm ${alarmId} not completed: ${e}`))
    .finally(() => staleEndings.delete(alarmId));
  staleEndings.set(alarmId, ending);
  return ending;
};

// The ending waits on the native queue, so the check moves on at the limit.
const autoCompleteStaleAlarm = (alarmId: string): Promise<void> =>
  withTimeout(endStale(alarmId), ALARM_SCREEN_READ_TIMEOUT_MS, undefined, () =>
    alarmLog.w("Detector", `stale alarm ${alarmId}: ending still waits`)
  );

// An alarm the Android service still rings never ends by age. Same rule as
// PendingChallengeRule; stale-rule.tsv pins both.
export const endsByAge = (alarmId: string, ageMs: number, ringingAlarmId: string | null) =>
  alarmId !== ringingAlarmId && ageMs > ALARM_DEFAULTS.STALE_ALARM_THRESHOLD_MS;

export async function detectActiveAlarm(
  scheduledAlarms: Record<string, ScheduledAlarm>,
  handledIds?: { has(id: string): boolean },
  retryCount = 0
): Promise<ActiveAlarmInfo | null> {
  // Check completed alarms first to avoid showing challenge for already-completed alarms
  let completedUnknown = false;
  const completedIds = new Set(
    await withTimeout(
      ExpoAlarm.getCompletedAlarmIds().catch((e) => {
        // Empty fallback risks re-showing a challenge for a completed alarm.
        alarmLog.w("Detector", `getCompletedAlarmIds failed: ${e?.message ?? e}`);
        return [];
      }),
      ALARM_SCREEN_READ_TIMEOUT_MS,
      [],
      () => {
        completedUnknown = true;
        alarmLog.w("Detector", "getCompletedAlarmIds timed out");
      }
    )
  );

  const now = Date.now();
  // Android only; iOS reads null and an empty list, so only age decides.
  const futureIds = new Set(await ExpoAlarm.getFutureAlarmIds());
  // The ringing id is read at each decision: a ring can start during any await,
  // and a ringing alarm is not waiting for later whatever the list said.
  const waitsForLater = (alarmId: string): boolean =>
    futureIds.has(alarmId) && ExpoAlarm.getRingingAlarmId() !== alarmId;
  // An alarm native re-armed for later keeps its first times, so its age says nothing.
  const endsNow = (alarmId: string, ageMs: number): boolean =>
    !waitsForLater(alarmId) && endsByAge(alarmId, ageMs, ExpoAlarm.getRingingAlarmId());

  // A held native queue answers late or never: a timeout is not retried,
  // since a retry would queue behind the same held call.
  const read = ExpoAlarm.getPendingChallenge().then(
    (pending): PendingRead => ({ pending }),
    (failure: unknown): PendingRead => ({ failure })
  );
  try {
    const answer = await withTimeout(read, ALARM_SCREEN_READ_TIMEOUT_MS, { pending: null }, () =>
      alarmLog.w("Detector", "getPendingChallenge timed out")
    );
    // Any rejection is retried, whatever its reason, a missing one included.
    if ("failure" in answer) throw answer.failure;
    const { pending } = answer;

    if (pending && !completedIds.has(pending.alarmId) && !handledIds?.has(pending.alarmId)) {
      if (endsNow(pending.alarmId, now - pending.timestamp)) {
        await autoCompleteStaleAlarm(pending.alarmId);
        return null;
      }

      return {
        alarmId: pending.alarmId,
        alarmType: pending.alarmType,
        title: pending.title,
        source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE,
      };
    }
  } catch (e) {
    if (retryCount < 2) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return detectActiveAlarm(scheduledAlarms, handledIds, retryCount + 1);
    }
    // Exhausted retries — this is the "can't detect a firing alarm" failure mode
    // the detector exists to catch, so it must be recorded, not swallowed.
    alarmLog.e(
      "Detector",
      `getPendingChallenge failed after retries: ${(e as Error)?.message ?? e}`
    );
  }

  // Unread, the completed list may hold an alarm a Stop already ended; only
  // the challenge read, which native hides once completed, may open a screen.
  if (completedUnknown) return null;

  // A quiet's re-ring is the quieted alarm, its task still owed.
  for (const alarm of Object.values(scheduledAlarms)) {
    if (
      runningQuietEnd(alarm, now) !== null &&
      !completedIds.has(alarm.alarmId) &&
      !handledIds?.has(alarm.alarmId)
    ) {
      return {
        alarmId: alarm.alarmId,
        alarmType: alarm.alarmType,
        title: alarm.title,
        source: ACTIVE_ALARM_SOURCE.QUIET,
      };
    }
  }

  // Check past-due alarms
  for (const alarm of Object.values(scheduledAlarms)) {
    if (
      alarm.triggerTime <= now &&
      // Native re-armed it for later; the store keeps the first trigger time.
      !waitsForLater(alarm.alarmId) &&
      !completedIds.has(alarm.alarmId) &&
      !handledIds?.has(alarm.alarmId)
    ) {
      if (endsNow(alarm.alarmId, now - alarm.triggerTime)) {
        await autoCompleteStaleAlarm(alarm.alarmId);
        continue;
      }

      return {
        alarmId: alarm.alarmId,
        alarmType: alarm.alarmType,
        title: alarm.title,
        source: ACTIVE_ALARM_SOURCE.PAST_DUE,
      };
    }
  }

  return null;
}

/**
 * Whether a stored alarm can open the alarm screen: its time has passed, or its
 * quiet runs. Also true for one `detectActiveAlarm` then finds ended or stale.
 */
export const mayOpenAlarm = (
  scheduledAlarms: Record<string, ScheduledAlarm>,
  now: number
): boolean =>
  Object.values(scheduledAlarms).some(
    (alarm) => alarm.triggerTime <= now || runningQuietEnd(alarm, now) !== null
  );

/**
 * The snoozed alarm that rings first, or null. A quiet's re-ring is not a
 * snooze: the quiet state shows it.
 */
export const detectSnoozedAlarm = async (
  scheduledAlarms: Record<string, ScheduledAlarm>
): Promise<ScheduledAlarm | null> => {
  const completedIds = new Set(
    await ExpoAlarm.getCompletedAlarmIds().catch((e) => {
      alarmLog.w("Detector", `getCompletedAlarmIds failed: ${e?.message ?? e}`);
      return [];
    })
  );
  const now = Date.now();
  const waiting = Object.values(scheduledAlarms).filter(
    (alarm) =>
      alarm.snoozeCount > 0 &&
      alarm.triggerTime > now &&
      alarm.isPreview !== true &&
      runningQuietEnd(alarm, now) === null &&
      !completedIds.has(alarm.alarmId)
  );
  return waiting.reduce<ScheduledAlarm | null>(
    (first, alarm) => (first === null || alarm.triggerTime < first.triggerTime ? alarm : first),
    null
  );
};

import { useAlarmStore, type ScheduledAlarm } from "@/stores/alarm";
import type { AlarmType } from "@/types/alarm";
import { toScheduledAlarmType } from "@/utils/alarmTypes";

type Scheduled = Record<string, ScheduledAlarm>;

/** This type's stored alarms; a rehearsal does not count. */
const realAlarms = (scheduled: Scheduled, type: AlarmType) => {
  const scheduledType = toScheduledAlarmType(type);
  return Object.values(scheduled).filter(
    (alarm) => alarm.alarmType === scheduledType && !alarm.isPreview
  );
};

/** The next armed alarm of this type, if any; a rehearsal does not count. */
export const useAlarmArmed = (type: AlarmType): ScheduledAlarm | undefined =>
  useAlarmStore((state) =>
    realAlarms(state.scheduledAlarms, type).reduce<ScheduledAlarm | undefined>(
      (next, alarm) => (next && next.triggerTime <= alarm.triggerTime ? next : alarm),
      undefined
    )
  );

// When this type next rings after `now`, or null. A passed ring stays stored
// until it is finished, so it is skipped.
export const useAlarmNextRing = (type: AlarmType, now: number): number | null =>
  useAlarmStore((state) =>
    realAlarms(state.scheduledAlarms, type)
      .map((alarm) => alarm.triggerTime)
      .filter((at) => at > now)
      .reduce<number | null>((first, at) => (first === null || at < first ? at : first), null)
  );

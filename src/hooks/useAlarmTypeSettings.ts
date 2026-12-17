import { Platform } from "react-native";
import * as ExpoAlarm from "expo-alarm";

import { ALARM_TYPE } from "@/constants/Alarm";
import { PlatformType } from "@/enums/app";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import type { AlarmType, AlarmTypeSettings } from "@/types/alarm";
import { alarmLog } from "@/utils/alarmReport";
import { scheduleFajrAlarm, scheduleFridayAlarm, withAlarmTypeLock } from "@/utils/alarmScheduler";
import { toNativeSettings } from "@/utils/alarmSettingsSync";
import { toScheduledAlarmType } from "@/utils/alarmTypes";

/** A settings change; switching the alarm on or off is setEnabled's. */
export type AlarmSettingsChange = Partial<Omit<AlarmTypeSettings, "enabled">>;

export type AlarmTypeSettingsApi = {
  settings: AlarmTypeSettings;
  update: (changes: AlarmSettingsChange) => void;
  /**
   * Schedules or cancels the alarm; a failed schedule turns it back off.
   * Resolves true when an enable armed the next alarm or a disable cancelled
   * every one, false otherwise, whatever the switch reads after.
   */
  setEnabled: (enabled: boolean) => Promise<boolean>;
};

const REBUILD_DEBOUNCE_MS = 500;

const SCHEDULE: Record<AlarmType, () => Promise<string | null>> = {
  [ALARM_TYPE.FAJR]: scheduleFajrAlarm,
  [ALARM_TYPE.FRIDAY]: scheduleFridayAlarm,
};

// Module scope, so every mount of one type shares a pending rebuild.
const pendingRebuilds = new Map<AlarmType, ReturnType<typeof setTimeout>>();

const rebuildDebounced = (alarmType: AlarmType, afterNativeSync: Promise<boolean>) => {
  clearTimeout(pendingRebuilds.get(alarmType));
  pendingRebuilds.set(
    alarmType,
    setTimeout(() => {
      pendingRebuilds.delete(alarmType);
      // Locked: a disable between cancel and recreate leaves a live alarm.
      withAlarmTypeLock(alarmType, async () => {
        // Scheduling reads native settings; a failed write rebuilds stale ones.
        if (!(await afterNativeSync)) return;
        await useAlarmStore.getState().cancelAlarmsByType(toScheduledAlarmType(alarmType));
        await SCHEDULE[alarmType]();
      }).catch((error: unknown) => alarmLog.e("Settings", `rebuild failed: ${String(error)}`));
    }, REBUILD_DEBOUNCE_MS)
  );
};

const writeSettings = (alarmType: AlarmType, requested: Partial<AlarmTypeSettings>) => {
  useAlarmSettingsStore.getState().updateSettings(alarmType, requested);
  // The store pairs tasks with a challenge. Native rebuilds a sent challenge's
  // stack, and a sent stack wins over its challenge.
  const { challenge, tasks } = useAlarmSettingsStore.getState()[alarmType];
  const changes = {
    ...requested,
    ...(requested.challenge !== undefined && { challenge }),
    ...(requested.tasks !== undefined && { challenge, tasks }),
  };

  const scheduledType = toScheduledAlarmType(alarmType);
  const native = toNativeSettings(changes);
  // setAlarmSettings resolves false rather than rejecting.
  const nativeSync =
    Object.keys(native).length > 0
      ? ExpoAlarm.setAlarmSettings(scheduledType, native)
      : Promise.resolve(true);
  nativeSync
    .then((ok) => {
      if (!ok) alarmLog.e("Settings", `native settings sync failed for ${scheduledType}`);
    })
    .catch((error: unknown) => alarmLog.e("Settings", `native sync threw: ${String(error)}`));

  // AlarmKit copies the sound into the alarm; Android reads it at fire time.
  const soundNeedsRebuild = changes.sound !== undefined && Platform.OS === PlatformType.IOS;
  const { enabled } = useAlarmSettingsStore.getState()[alarmType];
  if ((changes.timing || soundNeedsRebuild) && enabled) {
    rebuildDebounced(alarmType, nativeSync);
  }
};

// Serialized: a disable inside an enable's schedule leaves an alarm behind Off.
// The result is whether the write landed; the switch follows what is armed.
const setAlarmEnabled = (alarmType: AlarmType, enabled: boolean): Promise<boolean> =>
  withAlarmTypeLock(alarmType, async () => {
    writeSettings(alarmType, { enabled });
    const cancel = () =>
      useAlarmStore.getState().cancelAlarmsByType(toScheduledAlarmType(alarmType));
    // A failed enable can leave a later occurrence armed; the switch reads Off
    // only once nothing of this type is left.
    const undoEnable = async () => writeSettings(alarmType, { enabled: !(await cancel()) });
    try {
      if (enabled) {
        // Enabled is stored, so null is a real failure, not the disabled return.
        if ((await SCHEDULE[alarmType]()) !== null) return true;
        await undoEnable();
        return false;
      }
      if (await cancel()) return true;
      // The alarm is still armed, so the switch must not read Off.
      writeSettings(alarmType, { enabled: true });
      return false;
    } catch {
      if (enabled) await undoEnable().catch(() => writeSettings(alarmType, { enabled: true }));
      else writeSettings(alarmType, { enabled: true });
      return false;
    }
  });

/** One alarm type's settings and the writes that keep its alarm in step. */
export const useAlarmTypeSettings = (alarmType: AlarmType): AlarmTypeSettingsApi => {
  const settings = useAlarmSettingsStore((state) => state[alarmType]);
  return {
    settings,
    update: (changes) => writeSettings(alarmType, changes),
    setEnabled: (enabled) => setAlarmEnabled(alarmType, enabled),
  };
};

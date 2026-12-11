import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import { AlarmClock, BellRing, VolumeX } from "lucide-react-native";

import { ListRow } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { APP_STATE } from "@/constants/AppState";
import { useRingAgainTime } from "@/hooks/useRingAgainTime";
import { useAlarmStore, type ScheduledAlarm } from "@/stores/alarm";
import {
  detectActiveAlarm,
  detectSnoozedAlarm,
  type ActiveAlarmInfo,
} from "@/utils/activeAlarmDetector";
import { alarmLog } from "@/utils/alarmReport";
import { isolateName } from "@/utils/digits";
import { runningQuietEnd } from "@/utils/emergencyQuiet";
import { openAlarmOnRequest } from "@/hooks/useAlarmDeepLink";

type Found = {
  alarm: ActiveAlarmInfo;
  snoozed?: never;
  /** During an emergency quiet the alarm rings again at its end. */
  quietUntil: number | null;
  /** Its quiet ended while the banner was showing, so it rings again. */
  rangAgain: boolean;
};

/** Nothing rings yet: the alarm waits out its snooze. */
type Snoozed = { alarm?: never; snoozed: ScheduledAlarm };

export const ACTIVE_ALARM_BANNER_PART = {
  STATUS: "active-alarm-banner-status",
} as const;

const ActiveAlarmBanner = () => {
  const { t } = useTranslation();
  const ringAgainTime = useRingAgainTime();
  const [found, setFound] = useState<Found | Snoozed | null>(null);
  // Counts the snoozes that ended here, each a reason to look again.
  const [snoozeEnds, setSnoozeEnds] = useState(0);
  const scheduledAlarms = useAlarmStore((s) => s.scheduledAlarms);

  useEffect(() => {
    const checkActiveAlarm = async () => {
      try {
        const alarm = await detectActiveAlarm(scheduledAlarms);
        const snoozed = alarm ? null : await detectSnoozedAlarm(scheduledAlarms);
        setFound((shown) =>
          alarm
            ? {
                alarm,
                quietUntil: runningQuietEnd(scheduledAlarms[alarm.alarmId], Date.now()),
                // A snooze that ends here is the alarm ringing again.
                rangAgain: shown?.snoozed !== undefined,
              }
            : snoozed && { snoozed }
        );
      } catch (e) {
        // A failed native read hides the banner; it must not reach Today.
        alarmLog.w("Banner", `alarm check failed: ${(e as Error)?.message ?? e}`);
        setFound(null);
      }
    };

    void checkActiveAlarm();

    const sub = AppState.addEventListener("change", (state) => {
      if (state === APP_STATE.ACTIVE) {
        void checkActiveAlarm();
      }
    });

    return () => sub.remove();
  }, [scheduledAlarms, snoozeEnds]);

  const quietUntil = found?.alarm ? found.quietUntil : null;
  const snoozedUntil = found?.snoozed?.triggerTime ?? null;

  // The quiet's end time goes stale once the alarm rings again.
  useEffect(() => {
    if (quietUntil === null) return;
    const ends = setTimeout(
      () => setFound((now) => now && { ...now, quietUntil: null, rangAgain: true }),
      Math.max(0, quietUntil - Date.now())
    );
    return () => clearTimeout(ends);
  }, [quietUntil]);

  // The alarm rings when its snooze ends, so the banner looks again.
  useEffect(() => {
    if (snoozedUntil === null) return;
    const ends = setTimeout(
      () => setSnoozeEnds((count) => count + 1),
      Math.max(0, snoozedUntil - Date.now())
    );
    return () => clearTimeout(ends);
  }, [snoozedUntil]);

  if (!found) return null;

  // Mounted in every state so the flip to ringing is spoken.
  const status = (
    <SpokenStatus
      testID={ACTIVE_ALARM_BANNER_PART.STATUS}
      message={found.alarm && found.rangAgain ? t("alarm.banner.ringing") : null}
    />
  );

  if (found.snoozed) {
    const time = ringAgainTime(found.snoozed.triggerTime);
    const name = found.snoozed.baseTitle ?? found.snoozed.title;
    // A statement, not a control: nothing can be done until the alarm rings.
    return (
      <>
        <ListRow
          icon={AlarmClock}
          tile
          item
          title={t("alarm.banner.snoozed")}
          status={t("alarm.banner.snoozedStatus", {
            name: isolateName(name),
            when: t("alarm.banner.ringsAgain", { time: time.shown }),
          })}
          spokenStatus={t("a11y.join", {
            first: name,
            second: t("alarm.banner.ringsAgain", { time: time.spoken }),
          })}
        />
        {status}
      </>
    );
  }

  const activeAlarm = found.alarm;
  const hint = t("a11y.alarm.banner.hint");

  // The alarm screen holds the task; a running overlay keeps it instead.
  const handlePress = () => {
    openAlarmOnRequest(activeAlarm.alarmId, activeAlarm.alarmType);
  };

  if (quietUntil !== null) {
    const time = ringAgainTime(quietUntil);
    return (
      <>
        <ListRow
          icon={VolumeX}
          tile
          title={t("alarm.banner.quiet")}
          status={t("alarm.banner.ringsAgain", { time: time.shown })}
          spokenStatus={t("alarm.banner.ringsAgain", { time: time.spoken })}
          hint={hint}
          onPress={handlePress}
        />
        {status}
      </>
    );
  }

  return (
    <>
      <ListRow
        icon={BellRing}
        tile
        title={t("alarm.banner.ringing")}
        status={activeAlarm.title}
        hint={hint}
        onPress={handlePress}
      />
      {status}
    </>
  );
};

export default ActiveAlarmBanner;

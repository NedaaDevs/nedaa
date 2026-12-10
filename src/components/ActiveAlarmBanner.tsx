import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import { BellRing, VolumeX } from "lucide-react-native";

import { ListRow } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { APP_STATE } from "@/constants/AppState";
import { useQuietEndTime } from "@/hooks/useQuietEndTime";
import { useAlarmStore } from "@/stores/alarm";
import { detectActiveAlarm, type ActiveAlarmInfo } from "@/utils/activeAlarmDetector";
import { runningQuietEnd } from "@/utils/emergencyQuiet";
import { openAlarmOnRequest } from "@/hooks/useAlarmDeepLink";

type Found = {
  alarm: ActiveAlarmInfo;
  /** During an emergency quiet the alarm rings again at its end. */
  quietUntil: number | null;
  /** Its quiet ended while the banner was showing, so it rings again. */
  rangAgain: boolean;
};

export const ACTIVE_ALARM_BANNER_PART = {
  STATUS: "active-alarm-banner-status",
} as const;

const ActiveAlarmBanner = () => {
  const { t } = useTranslation();
  const quietEndTime = useQuietEndTime();
  const [found, setFound] = useState<Found | null>(null);
  const scheduledAlarms = useAlarmStore((s) => s.scheduledAlarms);

  useEffect(() => {
    const checkActiveAlarm = async () => {
      const alarm = await detectActiveAlarm(scheduledAlarms);
      setFound(
        alarm && {
          alarm,
          quietUntil: runningQuietEnd(scheduledAlarms[alarm.alarmId], Date.now()),
          rangAgain: false,
        }
      );
    };

    void checkActiveAlarm();

    const sub = AppState.addEventListener("change", (state) => {
      if (state === APP_STATE.ACTIVE) {
        void checkActiveAlarm();
      }
    });

    return () => sub.remove();
  }, [scheduledAlarms]);

  const quietUntil = found?.quietUntil ?? null;

  // The quiet's end time goes stale once the alarm rings again.
  useEffect(() => {
    if (quietUntil === null) return;
    const ends = setTimeout(
      () => setFound((now) => now && { ...now, quietUntil: null, rangAgain: true }),
      Math.max(0, quietUntil - Date.now())
    );
    return () => clearTimeout(ends);
  }, [quietUntil]);

  if (!found) return null;
  const activeAlarm = found.alarm;

  // The alarm screen holds the task; a running overlay keeps it instead.
  const handlePress = () => {
    openAlarmOnRequest(activeAlarm.alarmId, activeAlarm.alarmType);
  };

  const hint = t("a11y.alarm.banner.hint");
  // Mounted in both states so the flip from quiet to ringing is spoken.
  const status = (
    <SpokenStatus
      testID={ACTIVE_ALARM_BANNER_PART.STATUS}
      message={found.rangAgain ? t("alarm.banner.ringing") : null}
    />
  );

  if (quietUntil !== null) {
    const time = quietEndTime(quietUntil);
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

import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import { BellRing } from "lucide-react-native";

import { ListRow } from "@/components/ui/list-row";
import { useAlarmStore } from "@/stores/alarm";
import { detectActiveAlarm, type ActiveAlarmInfo } from "@/utils/activeAlarmDetector";
import { openAlarmOnRequest } from "@/hooks/useAlarmDeepLink";

export default function ActiveAlarmBanner() {
  const { t } = useTranslation();
  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarmInfo | null>(null);
  const scheduledAlarms = useAlarmStore((s) => s.scheduledAlarms);

  useEffect(() => {
    const checkActiveAlarm = async () => {
      const result = await detectActiveAlarm(scheduledAlarms);
      setActiveAlarm(result);
    };

    void checkActiveAlarm();

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void checkActiveAlarm();
      }
    });

    return () => sub.remove();
  }, [scheduledAlarms]);

  if (!activeAlarm) return null;

  // The alarm screen holds the task; a running overlay keeps it instead.
  const handlePress = () => {
    openAlarmOnRequest(activeAlarm.alarmId, activeAlarm.alarmType);
  };

  return (
    <ListRow
      icon={BellRing}
      tile
      title={t("alarm.banner.activeAlarm")}
      status={t("alarm.banner.tapToOpen", { title: activeAlarm.title })}
      // The hint says what a tap does; the name alone is spoken with the title.
      spokenStatus={activeAlarm.title}
      hint={t("a11y.alarm.banner.hint")}
      onPress={handlePress}
    />
  );
}

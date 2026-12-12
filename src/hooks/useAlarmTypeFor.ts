import type { PrayerId } from "@/constants/Prayer";
import { useAlarmSupported } from "@/hooks/useAlarmSupported";
import { useCardDay } from "@/hooks/useCardDay";
import type { AlarmType } from "@/types/alarm";
import { alarmTypeForPrayer } from "@/utils/alarmTypes";

/** The prayer's alarm on the day the cards show; null for none or no support. */
export const useAlarmTypeFor = (prayerId: PrayerId): AlarmType | null => {
  const { day } = useCardDay();
  const supported = useAlarmSupported();
  return supported && day ? alarmTypeForPrayer(prayerId, day) : null;
};

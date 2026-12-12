import { useClockTime, type ClockTime } from "@/hooks/useClockTime";
import { deviceTimeZone } from "@/utils/date";

/** The time an alarm rings again after a quiet or a snooze, drawn and spoken. */
export const useRingAgainTime = () => {
  const clockTime = useClockTime();
  return (until: number): ClockTime => clockTime(new Date(until), deviceTimeZone());
};

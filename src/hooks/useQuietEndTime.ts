import { useClockTime, type ClockTime } from "@/hooks/useClockTime";
import { deviceTimeZone } from "@/utils/date";

/** The time a running emergency quiet rings the alarm again, drawn and spoken. */
export const useQuietEndTime = () => {
  const clockTime = useClockTime();
  return (until: number): ClockTime => clockTime(new Date(until), deviceTimeZone());
};

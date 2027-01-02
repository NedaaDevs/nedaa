import { useTranslation } from "react-i18next";

import { COUNT_AXIS } from "@/constants/Countdown";
import { useFocusPrayer } from "@/hooks/useFocusPrayer";
import { durationText } from "@/utils/durationText";

/** The prayer that matters now in one line: "Fajr in 19 minutes", or how long ago it started. */
export const useNextPrayerLine = (): { line: string; time: Date } | null => {
  const { t } = useTranslation();
  const focus = useFocusPrayer({ paused: true });
  if (!focus) return null;

  const { count, name } = focus;
  const until = count.axis === COUNT_AXIS.UNTIL;
  const minutes = until ? Math.ceil(count.seconds / 60) : Math.floor(count.seconds / 60);
  return {
    line: t(until ? "places.in" : "places.since", {
      prayer: name,
      duration: durationText(minutes, t),
    }),
    time: count.named.time,
  };
};

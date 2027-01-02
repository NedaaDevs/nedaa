import { useTranslation } from "react-i18next";

import { useShownPlace } from "@/contexts/ShownPlaceContext";
import { useClockTime, type ClockTime } from "@/hooks/useClockTime";
import { useTodayClock } from "@/hooks/useTodayClock";
import { deviceTimeZone } from "@/utils/date";
import { durationText } from "@/utils/durationText";
import { zoneDifferenceMinutes } from "@/utils/zoneDifference";

/** Minutes the shown place runs ahead of this phone; 0 when the clocks agree. */
const useMinutesAhead = (): number => {
  const place = useShownPlace();
  const now = useTodayClock();
  if (!place) return 0;
  return zoneDifferenceMinutes(deviceTimeZone(), place.city.timezone, now.getTime()) ?? 0;
};

type YourTimeText = "places.yourTime" | "places.atYourTime";

/** Writes a moment at the shown place by this phone's clock; null when both clocks agree. */
export const useYourTime = (
  text: YourTimeText = "places.yourTime"
): ((time: Date) => ClockTime) | null => {
  const { t } = useTranslation();
  const clock = useClockTime();
  const ahead = useMinutesAhead();
  if (ahead === 0) return null;
  return (time) => {
    const { shown, spoken } = clock(time, deviceTimeZone());
    return {
      shown: t(text, { time: shown }),
      spoken: t(text, { time: spoken }),
    };
  };
};

/** How far the shown place's clock is from this phone's, such as "6 hours behind". */
export const useClockGap = (): string => {
  const { t } = useTranslation();
  const ahead = useMinutesAhead();
  if (ahead === 0) return t("places.sameTime");
  return t(ahead > 0 ? "places.ahead" : "places.behind", {
    duration: durationText(Math.abs(ahead), t),
  });
};

import type { TFunction } from "i18next";

import { COUNT_AXIS } from "@/constants/Countdown";
import { DURATION_JOIN, durationText } from "@/utils/durationText";
import type { FocusCount } from "@/utils/focusCount";

/** A figure's duration in whole minutes; spoken seconds would never finish. */
export const spokenDuration = ({ axis, seconds }: FocusCount, t: TFunction): string => {
  const minutes = Math.max(
    1,
    axis === COUNT_AXIS.UNTIL ? Math.ceil(seconds / 60) : Math.floor(seconds / 60)
  );
  return durationText(minutes, t, DURATION_JOIN.SPOKEN);
};

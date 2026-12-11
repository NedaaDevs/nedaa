/** The status bar's time, HH:mm, for an app build that names no clock. */
export const PINNED_CLOCK = "09:41";

/** The iOS status bar shows h:mm. */
export const iosStatusTime = (clock: string): string => {
  const [hours = "0", minutes = "00"] = clock.split(":");
  return `${Number(hours) % 12 || 12}:${minutes}`;
};

/** Android's demo mode takes hhmm. */
export const androidDemoClock = (clock: string): string => clock.replace(":", "");

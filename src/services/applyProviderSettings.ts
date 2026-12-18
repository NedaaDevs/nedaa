/**
 * The steps that carry a saved provider setting to the user. Named to match the
 * `location.update.step.*` copy, which describes the same work.
 */
import { STEP_OUTCOME, type StepOutcome } from "@/constants/Location";
import { BOOKING_REASON, type BookingReason } from "@/constants/logEvents/booking";

export type ApplyStep = "prayerTimes" | "notifications" | "alarms";

export type ApplyProviderSettingsDeps<Saved> = {
  saveSettings: () => Promise<Saved>;
  /** Resolves false while a year it fetched is still owed. */
  loadPrayerTimes: (forceGetAndStore: boolean) => Promise<boolean>;
  // The notifications' result is unused here; the apply needs only completion.
  scheduleAllNotifications: (reason: BookingReason) => Promise<unknown>;
  rescheduleAllAlarms: () => Promise<StepOutcome>;
  reloadPrayerWidgets: () => void;
  markSettingsApplied: (saved: Saved) => void;
};

/**
 * Every step must succeed before the edit counts as applied. Throws on the first
 * failure, leaving the settings dirty for a retry; resolves whether it applied.
 */
export const applyProviderSettings = async <Saved>(
  deps: ApplyProviderSettingsDeps<Saved>,
  onStep: (step: ApplyStep) => void
): Promise<boolean> => {
  const saved = await deps.saveSettings();

  onStep("prayerTimes");
  const landed = await deps.loadPrayerTimes(true);

  onStep("notifications");
  await deps.scheduleAllNotifications(BOOKING_REASON.CALCULATION_CHANGED);

  onStep("alarms");
  const alarms = await deps.rescheduleAllAlarms();

  deps.reloadPrayerWidgets();

  // A year the load still owes, or an alarm left on the old times, keeps the
  // edit pending for a retry.
  const applied = landed && alarms !== STEP_OUTCOME.FAILED && alarms !== STEP_OUTCOME.PARTIAL;
  if (applied) deps.markSettingsApplied(saved);
  return applied;
};

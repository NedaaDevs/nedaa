import { MessageToast } from "@/components/feedback/MessageToast";
import i18n from "@/localization/i18n";
import { isBookingSettled, useNotificationStore } from "@/stores/notification";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("notifications");

// Books the alerts again after a failed booking; false if it fails again.
const rebook = async (): Promise<boolean> => {
  const { withBatch, requestReschedule } = useNotificationStore.getState();
  await withBatch(requestReschedule);
  return isBookingSettled();
};

/** Says the alerts were not set, and offers to book them again. */
export const warnAlertsNotSet = (): void => {
  MessageToast.showError(i18n.t("prayerDetail.alertsNotSet"), {
    action: { label: i18n.t("common.retry"), onPress: () => void bookOrWarn(rebook) },
  });
};

/** Runs a write that books the alerts; on failure, says so and offers a retry. */
export const bookOrWarn = async (write: () => Promise<boolean>): Promise<boolean> => {
  let booked = false;
  try {
    booked = await write();
  } catch (error) {
    log.e("Alerts", "booking after a write failed", error instanceof Error ? error : undefined);
  }
  if (!booked) warnAlertsNotSet();
  return booked;
};

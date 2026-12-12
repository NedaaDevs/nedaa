import { QADA_REMINDER_TYPE } from "@/constants/Qada";
import { QadaDB } from "@/services/qada-db";
import { useNotificationStore } from "@/stores/notification";
import { useQadaStore } from "@/stores/qada";
import { useQuranRemindersStore } from "@/stores/quranReminders";
import { AppLogger } from "@/utils/appLogger";
import { turnOffSilencedAlerts } from "@/utils/silencedAlerts";
import { waitForHydration } from "@/utils/storeHydration";

const log = AppLogger.create("notifications");

// Bounds the wait on each store's disk read; a store still loading leaves the work to the next launch.
const HYDRATION_WAIT_MS = 10_000;

// A save of the person's own choice clears the flag, and that choice wins.
const stillOwed = () => useQadaStore.getState().reminderOffPending;

// Turns off the Qada reminder on disk; false if its row fails to read or write.
// The row is seeded at install, so a null read is a failed one.
const turnOffQadaReminder = async (): Promise<boolean> => {
  const stored = await QadaDB.getSettings();
  if (!stored) return false;
  if (!stillOwed()) return true;
  if (stored.reminder_type !== QADA_REMINDER_TYPE.NONE) {
    const written = await QadaDB.updateSettings({ reminder_type: QADA_REMINDER_TYPE.NONE });
    if (!written) return false;
  }
  if (stillOwed()) {
    useQadaStore.setState({ reminderType: QADA_REMINDER_TYPE.NONE, reminderOffPending: false });
  }
  return true;
};

const run = async (): Promise<void> => {
  let timedOut = false;
  const onTimeout = () => {
    timedOut = true;
  };
  await Promise.all(
    [useNotificationStore.persist, useQuranRemindersStore.persist, useQadaStore.persist].map(
      (persist) => waitForHydration(persist, { timeoutMs: HYDRATION_WAIT_MS, onTimeout })
    )
  );
  if (timedOut) {
    log.w("SwitchRemoval", "a store did not load in time; left for the next launch");
    return;
  }

  if (useNotificationStore.getState().settings.enabled === false) {
    // Recorded first, so a run cut short still owes the Qada row.
    useQadaStore.setState({ reminderOffPending: true });
    useQuranRemindersStore.setState((state) => ({
      reminders: state.reminders.map((reminder) => ({ ...reminder, enabled: false })),
    }));
    // One write: with `enabled` true, the turn-off never reruns over later choices.
    useNotificationStore.setState((state) => {
      const off = turnOffSilencedAlerts(state);
      return { ...off, settings: { ...off.settings, enabled: true } };
    });
    log.i("SwitchRemoval", "alerts switch removed; each alert keeps its own switch");
  }

  // Apart from the rest, so a failing database never holds back the other alerts.
  if (useQadaStore.getState().reminderOffPending && !(await turnOffQadaReminder())) {
    log.w("SwitchRemoval", "qada reminder not written; left for the next launch");
  }
};

// Finishes removing the switch for a person who had it off; until then nothing
// is booked. The launch books right after; a failure waits for the next one.
export const finishAlertsSwitchRemoval = async (): Promise<void> => {
  try {
    await run();
  } catch (error) {
    log.e(
      "SwitchRemoval",
      "run failed; left for the next launch",
      error instanceof Error ? error : undefined
    );
  }
};

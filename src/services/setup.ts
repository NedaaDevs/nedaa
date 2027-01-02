import { CITY_CHECK_TRIGGER } from "@/constants/CityCheck";
import { LOG_EVENT, SETUP_STEP, type AppSetupStep } from "@/constants/LogEvents";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import { runCityCheck } from "@/services/cityCheck";
import { AppLogger } from "@/utils/appLogger";

// Types
import type { PrayerTimesStore } from "@/stores/prayerTimes";
import type { NotificationStore } from "@/stores/notification";

// Stores
import { drainWidgetOps } from "@/services/qadaWidgetOps";
import { useQadaStore } from "@/stores/qada";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { awaitPendingReapply, useProviderSettingsStore } from "@/stores/providerSettings";

// Utils
import { ensureAlarmsScheduled, waitForAlarmStores } from "@/utils/alarmScheduler";
import { registerAlarmCopySync } from "@/utils/alarmCopy";
import { registerAlarmLookSync } from "@/utils/alarmLook";
import { pushSavedWakeTasks } from "@/utils/alarmSettingsSync";
import { registerForegroundReschedule } from "@/utils/foregroundReschedule";
import { finishAlertsSwitchRemoval } from "@/utils/alertsSwitchRemoval";
import { reloadPrayerWidgets, setWidgetReloadErrorHandler } from "expo-widget";
import { refreshSavedPlaces } from "@/services/savedPlaces";
import { syncWidgetPayloads } from "@/services/widgetPayloads";
import { logLaunchWidgetAttachContext, logWidgetReloadError } from "@/services/widgetDiagnostics";

// Background task
import { registerBackgroundRefresh } from "@/tasks/backgroundRefresh";
import { BackgroundTaskLog } from "@/services/background-task-log";
import { BOOKING_REASON } from "@/constants/logEvents/booking";

export const appSetup = async (
  prayerStore: PrayerTimesStore,
  notificationStore: NotificationStore
) => {
  // Outside the try: a launch that fails still needs a resume path, and this is
  // the only one. Synchronous, and it awaits alarm hydration itself.
  registerForegroundReschedule();
  // Outside the try too: a failed load still syncs native text and theme.
  registerAlarmCopySync();
  registerAlarmLookSync();
  setWidgetReloadErrorHandler(logWidgetReloadError);

  // Not awaited: the check can wait on a fix and must not hold launch scheduling.
  if (!IS_SCREENSHOT_MODE) void runCityCheck(CITY_CHECK_TRIGGER.LAUNCH);
  // Not awaited either: the user's own times and alerts never wait on another place.
  void refreshSavedPlaces();

  // Ahead of every booking, and of the fallible loads below: until it finishes,
  // a person who had the in-app switch off gets nothing. It never throws.
  await finishAlertsSwitchRemoval();

  // The step running when the block throws, so the log names it.
  let step: AppSetupStep = SETUP_STEP.AWAIT_REAPPLY;
  try {
    const { loadPrayerTimes } = prayerStore;

    // A pending reapply forces the refetch, since cached times satisfy a normal load.
    // The flag clears once every fetched year lands; a later load retries.
    const pendingReapply = await awaitPendingReapply();
    step = SETUP_STEP.LOAD_PRAYER_TIMES;
    const landed = await loadPrayerTimes(pendingReapply);
    if (pendingReapply && landed) {
      useProviderSettingsStore.getState().clearPendingReapply();
    }
    // Gate scheduling on alarm-store rehydration; reading defaults here silently
    // skips scheduling for the launch. Bounded so setup can never hang.
    step = SETUP_STEP.WAIT_ALARM_STORES;
    await waitForAlarmStores();
    step = SETUP_STEP.PUSH_WAKE_TASKS;
    await pushSavedWakeTasks();
    step = SETUP_STEP.SCHEDULE_ALARMS;
    await ensureAlarmsScheduled();

    // Load qada data (needed for notification scheduling), with the widget's taps written first
    step = SETUP_STEP.DRAIN_QADA_WIDGET;
    await drainWidgetOps();
    step = SETUP_STEP.LOAD_QADA;
    const qadaStore = useQadaStore.getState();
    await qadaStore.loadData();

    step = SETUP_STEP.INIT_UMRAH_DB;
    const umrahStore = useUmrahGuideStore.getState();
    await umrahStore.initializeDb();

    step = SETUP_STEP.SCHEDULE_NOTIFICATIONS;
    await notificationStore.scheduleAllNotifications(BOOKING_REASON.LAUNCH);

    step = SETUP_STEP.INIT_TASK_LOG;
    await BackgroundTaskLog.initialize();
    step = SETUP_STEP.REGISTER_BACKGROUND_REFRESH;
    await registerBackgroundRefresh();

    // Ahead of the refresh, so the record of what could attach precedes the attaching.
    step = SETUP_STEP.RELOAD_WIDGETS;
    logLaunchWidgetAttachContext();
    reloadPrayerWidgets();
    step = SETUP_STEP.SYNC_WIDGETS;
    await syncWidgetPayloads();
  } catch (error) {
    AppLogger.event(LOG_EVENT.LAUNCH_SETUP_FAILED, { step }, error);
  }
};

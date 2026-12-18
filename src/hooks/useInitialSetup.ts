import { useEffect } from "react";

import { LOG_EVENT, SETUP_STEP, type HookSetupStep } from "@/constants/LogEvents";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";

// Stores
import { useAppStore } from "@/stores/app";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useNotificationStore } from "@/stores/notification";
import { useCustomSoundsStore } from "@/stores/customSounds";

// Services
import { appSetup } from "@/services/setup";
import { initDatabases } from "@/services/databases";
import { AppLogger } from "@/utils/appLogger";
import { installLifecycleLogging } from "@/utils/appLifecycle";
import { processNativeDiagnostics } from "@/utils/nativeDiagnostics";
// Each registers its section of the diagnostic report.
import "@/services/soundStateReport";
import "@/services/stateReport";

// Screenshot mode
import { seedScreenshotState } from "@/screenshot-mode/seedScreenshotState";

export const useInitialSetup = () => {
  const isFirstRun = useAppStore((state) => state.isFirstRun);

  useEffect(() => {
    // Onboarding sessions are logged too, so these run before the first-run gate.
    // Both are idempotent for the re-run when isFirstRun flips.
    installLifecycleLogging();
    AppLogger.prune();
    // Drain OS-level diagnostics from the previous session into the crash log (best-effort).
    void processNativeDiagnostics();

    if (!IS_SCREENSHOT_MODE && isFirstRun) return;

    // The step running when initialization throws, so the log names it.
    let step: HookSetupStep = SETUP_STEP.INIT_DATABASES;
    const initializeApp = async () => {
      if (IS_SCREENSHOT_MODE) {
        seedScreenshotState();
      }
      await initDatabases();

      step = SETUP_STEP.INIT_CUSTOM_SOUNDS;
      await useCustomSoundsStore.getState().initialize();

      step = SETUP_STEP.APP_SETUP;
      await appSetup(usePrayerTimesStore.getState(), useNotificationStore.getState());
    };

    initializeApp().catch((error) => {
      AppLogger.event(LOG_EVENT.LAUNCH_SETUP_FAILED, { step }, error);
    });
  }, [isFirstRun]);
};

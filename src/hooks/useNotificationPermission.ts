import { useEffect, useState, useSyncExternalStore } from "react";
import type { PermissionStatus } from "expo-notifications";

import { useAppVisibility } from "@/hooks/useAppVisibility";
import { AppLogger } from "@/utils/appLogger";
import { readPromptsAnswered, subscribeToPermissionPrompts } from "@/utils/notificationAccess";
import { checkPermissions } from "@/utils/notifications";

const log = AppLogger.create("notifications");

/**
 * The phone's notification permission, read on mount, on each return and after
 * each in-app prompt; null until a read succeeds. A failed read keeps the last status read.
 */
export const useNotificationPermission = () => {
  const { becameActiveAt } = useAppVisibility();
  const promptsAnswered = useSyncExternalStore(subscribeToPermissionPrompts, readPromptsAnswered);
  const [status, setStatus] = useState<PermissionStatus | null>(null);

  useEffect(() => {
    let live = true;
    checkPermissions()
      .then((next) => {
        if (live) setStatus(next.status);
      })
      .catch((error: unknown) =>
        log.e(
          "Permission",
          "the notification permission did not read",
          error instanceof Error ? error : new Error(String(error))
        )
      );
    return () => {
      live = false;
    };
  }, [becameActiveAt, promptsAnswered]);

  return status;
};

import { useEffect, useState } from "react";
import type { PermissionStatus } from "expo-notifications";

import { useAppVisibility } from "@/hooks/useAppVisibility";
import { AppLogger } from "@/utils/appLogger";
import { checkPermissions } from "@/utils/notifications";

const log = AppLogger.create("notifications");

/**
 * The phone's notification permission, read on mount and on each return; null
 * until a read succeeds. A failed read keeps the last status read.
 */
export const useNotificationPermission = () => {
  const { becameActiveAt } = useAppVisibility();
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
  }, [becameActiveAt]);

  return status;
};

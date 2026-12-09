import { useEffect, useRef, type RefObject } from "react";
import { PermissionStatus } from "expo-notifications";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";

import type { StateAction } from "@/components/ui/state-panel";

import { NOTIFICATION_ACCESS, type NotificationAccess } from "@/constants/Notification";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import { useNotificationStore } from "@/stores/notification";
import { focusOn } from "@/utils/accessibilityFocus";
import { AppLogger } from "@/utils/appLogger";
import {
  askNotificationPermission,
  openPhoneNotificationSettings,
} from "@/utils/notificationAccess";

const log = AppLogger.create("notifications");

// Asks, then books; the press drops the promise, so errors end here.
const askAndBook = async () => {
  try {
    if ((await askNotificationPermission()) === PermissionStatus.GRANTED) {
      await useNotificationStore.getState().requestReschedule();
    }
  } catch (error) {
    log.e("Permission", "ask or booking failed", error instanceof Error ? error : undefined);
  }
};

const ACCESS_FOR: Record<PermissionStatus, NotificationAccess> = {
  [PermissionStatus.GRANTED]: NOTIFICATION_ACCESS.ALLOWED,
  [PermissionStatus.UNDETERMINED]: NOTIFICATION_ACCESS.NOT_ASKED,
  [PermissionStatus.DENIED]: NOTIFICATION_ACCESS.DENIED,
};

/**
 * Whether alerts can reach the person, and the one way to change it: the phone's prompt when it was
 * never asked, the phone's settings once refused. Unknown until the first read lands.
 */
export const useNotificationAccess = () => {
  const { t } = useTranslation();
  const status = useNotificationPermission();
  const access = status === null ? NOTIFICATION_ACCESS.UNKNOWN : ACCESS_FOR[status];
  const notAsked = access === NOTIFICATION_ACCESS.NOT_ASKED;
  // Unread or failed reads ask: iOS Settings lists no notifications for an
  // app that never asked, and a decided phone shows no prompt.
  const asks = notAsked || access === NOTIFICATION_ACCESS.UNKNOWN;
  const action: StateAction = {
    label: t(asks ? "alerts.permission.allow" : "notification.permission.openSettings"),
    hint: t(asks ? "a11y.alerts.permission.allowHint" : "a11y.settings.notification.openHint"),
    onPress: () => void (asks ? askAndBook() : openPhoneNotificationSettings()),
  };
  return {
    access,
    // An unread status claims no block, so stored options stay in view.
    blocked: notAsked || access === NOTIFICATION_ACCESS.DENIED,
    notAsked,
    action,
  };
};

export type NotificationAccessState = ReturnType<typeof useNotificationAccess>;

/** Moves screen-reader focus to `target` when options replace the blocked state. */
export const useFocusWhenUnblocked = (blocked: boolean, target: RefObject<HostInstance | null>) => {
  const wasBlocked = useRef(blocked);
  useEffect(() => {
    if (wasBlocked.current && !blocked) focusOn(target.current);
    wasBlocked.current = blocked;
  }, [blocked, target]);
};

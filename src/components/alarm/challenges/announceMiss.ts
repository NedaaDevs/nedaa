import { AccessibilityInfo } from "react-native";

/** Queued on iOS: the board's next focus move cuts a plain line. */
export const announceMiss = (message: string) =>
  AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });

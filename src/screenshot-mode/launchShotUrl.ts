import { Platform, Settings } from "react-native";

import { SCREENSHOT_LAUNCH_ARGUMENT } from "@/constants/Screenshot";
import { PlatformType } from "@/enums/app";

// The shot an iOS capture tool passed as a launch argument. A launch argument
// opens the screen with no "Open in app?" prompt; Android sends an intent.
export const launchShotUrl = (): string | null => {
  if (Platform.OS !== PlatformType.IOS) return null;
  const url: unknown = Settings.get(SCREENSHOT_LAUNCH_ARGUMENT);
  return typeof url === "string" && url.length > 0 ? url : null;
};

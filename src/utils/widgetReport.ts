import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";

import { appGroupId } from "@/constants/App";
import { PlatformType } from "@/enums/app";

const WIDGET_LOG_FILE = "widget-diagnostics.log";
export const WIDGET_REPORT_SECTION = "widgets";
const EMPTY = "(empty)";
const UNAVAILABLE = "(unavailable)";

export const readWidgetReport = async (): Promise<string> => {
  try {
    const directory =
      Platform.OS === PlatformType.IOS
        ? Paths.appleSharedContainers[appGroupId]
        : Platform.OS === PlatformType.ANDROID
          ? Paths.document
          : undefined;
    if (!directory) return UNAVAILABLE;
    const file = new File(directory, WIDGET_LOG_FILE);
    return file.exists ? (await file.text()) || EMPTY : EMPTY;
  } catch {
    // File errors can contain private sandbox paths.
    return UNAVAILABLE;
  }
};

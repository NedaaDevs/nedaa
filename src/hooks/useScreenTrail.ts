import { useEffect } from "react";
import { useSegments } from "expo-router";

import { ExpoDiagnosticsModule } from "../../modules/expo-diagnostics/src";

import { LOG_EVENT } from "@/constants/LogEvents";
import { AppLogger } from "@/utils/appLogger";

/** Logs each screen and notes it for a crash record, as a pattern: `[type]`, never the value. */
export const useScreenTrail = (): void => {
  const segments = useSegments();
  // A new array each render: the joined text is what tells a new screen.
  const key = segments.join("/");

  useEffect(() => {
    AppLogger.event(LOG_EVENT.SCREEN_SHOWN, { route: key.split("/").filter(Boolean) });
    // A missed note only leaves the last screen on a crash record.
    ExpoDiagnosticsModule.setScreen(key).catch(() => {});
  }, [key]);
};

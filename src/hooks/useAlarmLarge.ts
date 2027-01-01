import { use } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AlarmLargeContext } from "@/contexts/AlarmLargeContext";
import { useBigSkyRoom } from "@/hooks/useBigSky";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { alarmLarge, type AlarmLarge } from "@/utils/alarmLarge";

/** The large layout for the window. Read outside the pane pair. */
export const useAlarmLargeForWindow = (): AlarmLarge | null => {
  const room = useBigSkyRoom();
  const { top, bottom } = useSafeAreaInsets();
  return alarmLarge(room, usePaneLayout(), room.window.height - top - bottom);
};

/** The large layout of the ringing ground around this view, or null. */
export const useAlarmLarge = (): AlarmLarge | null => use(AlarmLargeContext);

/** How many times a phone's size a task's cards and pads draw. */
export const useBoardScale = (): number => useAlarmLarge()?.board ?? 1;

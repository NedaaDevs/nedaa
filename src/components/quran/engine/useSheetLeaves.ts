import { use } from "react";
import { useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { SheetContext } from "@/components/quran/engine/PageTurnContext";

/** Tells a page once it has slid out of sight, where it can go back to its top unseen. */
export const useSheetLeaves = (onLeave: () => void) => {
  const sheet = use(SheetContext);
  useAnimatedReaction(
    () => sheet !== null && Math.abs(sheet.position.get() - sheet.unit) >= 1,
    (gone, was) => {
      // The first look, at a sheet that waits beside the page, is no leaving.
      if (gone && was === false) scheduleOnRN(onLeave);
    }
  );
};

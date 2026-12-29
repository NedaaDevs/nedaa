import { use } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HideAyahsContext } from "@/components/quran/engine/hide/useHideAyahs";
import { spaceValue } from "@/components/ui/media";
import { hidePillFoot, hideStripHeight } from "@/utils/hidePill";

/** The height a scrolling page leaves free for the Hide ayahs pill; 0 while it is off. */
export const useHideStrip = () => {
  const { bottom } = useSafeAreaInsets();
  const hiding = use(HideAyahsContext)?.hiding;
  return hiding ? hideStripHeight(hidePillFoot(bottom, spaceValue("$inline"))) : 0;
};

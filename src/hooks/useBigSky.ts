import { useWindowDimensions } from "react-native";

import { FOLD_STATE } from "@/constants/Fold";
import { useFold } from "@/hooks/useFold";
import { usePaneWidth } from "@/hooks/usePaneLayout";
import { useTextScale } from "@/hooks/useTextScale";
import { bigSky, type BigSky, type BigSkyRoom } from "@/utils/bigSky";

/** The room a large layout on the sky has. Read outside the pane pair. */
export const useBigSkyRoom = (): BigSkyRoom => ({
  window: useWindowDimensions(),
  frame: usePaneWidth(),
  textScale: useTextScale(),
  folded: useFold().state !== FOLD_STATE.NONE,
});

/** Today's large layout for the window it draws in, or null. */
export const useBigSky = (): BigSky | null => bigSky(useBigSkyRoom());

import { useWindowDimensions } from "react-native";

import { FOLD_STATE } from "@/constants/Fold";
import { useFold } from "@/hooks/useFold";
import { usePaneWidth } from "@/hooks/usePaneLayout";
import { useTextScale } from "@/hooks/useTextScale";
import { bigSky, type BigSky } from "@/utils/bigSky";

/** Today's large layout for the window it draws in, or null. Read outside the pane pair. */
export const useBigSky = (): BigSky | null =>
  bigSky({
    window: useWindowDimensions(),
    frame: usePaneWidth(),
    textScale: useTextScale(),
    folded: useFold().state !== FOLD_STATE.NONE,
  });

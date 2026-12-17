import { use } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FOLD_STATE } from "@/constants/Fold";
import { PaneWidthContext } from "@/contexts/PaneWidthContext";
import { useFold } from "@/hooks/useFold";
import { useTextScale } from "@/hooks/useTextScale";
import { paneLayout, type PaneLayout } from "@/utils/paneLayout";

const NO_INSETS = { left: 0, right: 0 } as const;

/** The panes that fit where this view draws, and the width they share. */
export const usePanes = (): { layout: PaneLayout; width: number } => {
  const pane = use(PaneWidthContext);
  const window = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const textScale = useTextScale();
  const fold = useFold();
  // Inside a pane, its width; outside, the window inside its side insets, and its fold.
  const room =
    pane === null
      ? {
          width: window.width,
          insets: { left, right },
          fold: fold.state === FOLD_STATE.NONE ? undefined : fold.band,
        }
      : { width: pane, insets: NO_INSETS };
  return {
    layout: paneLayout({ ...room, textScale }),
    width: room.width - room.insets.left - room.insets.right,
  };
};

/** The panes that fit where this view draws: the window, or the pane around it. */
export const usePaneLayout = (): PaneLayout => usePanes().layout;

/** The width this view draws in: its pane's, or the app's frame. */
export const usePaneWidth = (): number => usePanes().width;

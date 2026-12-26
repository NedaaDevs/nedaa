import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  halfMargins,
  halfRooms,
  type DialogHalf,
  type SheetMargins,
  usableHalf,
} from "@/components/ui/actionsheet/presentation";
import { FOLD_AXIS, FOLD_STATE } from "@/constants/Fold";
import { useRTL } from "@/contexts/RTLContext";
import { useFold } from "@/hooks/useFold";
import { paneReach } from "@/utils/paneLayout";
import { sidePadding } from "@/utils/safeArea";

type FoldedSheet = {
  /** Beside an upright fold, the margins that keep a sheet in its half. */
  margins?: SheetMargins;
  /** Under a level fold, the height left below it. */
  maxHeight?: number;
};

/** Where a fold leaves a sheet to stand; empty with no fold, half or room. */
export const useFoldedSheet = (half?: DialogHalf): FoldedSheet => {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const fold = useFold();
  if (!half || fold.state === FOLD_STATE.NONE) return {};

  const { axis, start, size } = fold.band;
  const middle = start + size / 2;
  const reach = paneReach(size);
  if (axis === FOLD_AXIS.HORIZONTAL) return { maxHeight: height - middle - reach };

  // The band is measured from the frame's reading start, inside the inset.
  const fromStart = sidePadding(insets, isRTL).paddingStart + middle;
  const rooms = halfRooms(width, isRTL ? width - fromStart : fromStart, reach);
  const side = usableHalf(rooms, insets, half);
  return side ? { margins: halfMargins(width, rooms, insets, side, isRTL) } : {};
};

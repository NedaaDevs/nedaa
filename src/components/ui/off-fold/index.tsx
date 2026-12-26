import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { PANES } from "@/constants/Panes";
import { usePanes } from "@/hooks/usePaneLayout";
import type { PaneLayout } from "@/utils/paneLayout";

export const OFF_FOLD_ID = "off-fold";

/** The room beside a vertical fold; nothing where no fold is reported. */
const besideFold = (layout: PaneLayout, room: number) => {
  if (layout.panes === PANES.ONE)
    return layout.width < room ? { marginStart: layout.lead, width: layout.width } : null;
  if (!layout.onFold) return null;
  return { marginStart: layout.lead + layout.start + layout.gap, width: layout.end };
};

/**
 * A page of one centred column. A vertical fold would cross it, so there it
 * takes a pair's end pane, where the ringing screens hold their actions.
 */
export const OffFold = ({ children }: { children: ReactNode }) => {
  const { layout, width } = usePanes();
  return (
    <View testID={OFF_FOLD_ID} style={[styles.fill, besideFold(layout, width)]}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({ fill: { flex: 1 } });

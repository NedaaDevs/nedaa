import { use, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { PANE_PART } from "@/components/ui/pane-pair";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { PANES } from "@/constants/Panes";
import { PanePairedContext, PaneWidthContext } from "@/contexts/PaneWidthContext";
import { SideTabsRoomContext, type SideTabsRoom } from "@/contexts/SideTabsRoomContext";
import { usePanes } from "@/hooks/usePaneLayout";
import { useTextScale } from "@/hooks/useTextScale";
import type { PaneLayout } from "@/utils/paneLayout";

/** A column of short names beside an icon, at the default text size. */
const LIST_WIDTH = 200;

/** The pair's columns in the frame; a fold sets its own. */
const columns = (layout: PaneLayout, room: number, list: number) => {
  if (layout.panes === PANES.ONE) return { lead: layout.lead, start: 0, gap: 0, end: layout.width };
  if (layout.onFold) return layout;
  const end = Math.min(room - list - layout.gap, EXPANDED_WIDTH.COLUMN);
  const lead = Math.floor((room - list - layout.gap - end) / 2);
  return { lead, start: list, gap: layout.gap, end };
};

type PaneProps = {
  testID: typeof PANE_PART.START | typeof PANE_PART.END;
  width: number;
  /** The frame's room outside the panes, beside a fold. */
  outside?: SideTabsRoom;
  children: ReactNode;
};

const Pane = ({ testID, width, outside, children }: PaneProps) => {
  const paired = use(PanePairedContext);
  const room = use(SideTabsRoomContext);
  const inner = testID === PANE_PART.START ? "paddingEnd" : "paddingStart";
  const sides = outside
    ? {
        paddingStart: (room?.paddingStart ?? 0) + outside.paddingStart,
        paddingEnd: (room?.paddingEnd ?? 0) + outside.paddingEnd,
      }
    : room;
  return (
    <PaneWidthContext value={width}>
      <SideTabsRoomContext value={sides && paired ? { ...sides, [inner]: 0 } : sides}>
        <View testID={testID} collapsable={false} style={paired ? { width } : styles.alone}>
          {children}
        </View>
      </SideTabsRoomContext>
    </PaneWidthContext>
  );
};

/**
 * A narrow list of names beside the page they open, where two panes fit;
 * elsewhere the page alone. No pane lies across a vertical fold.
 */
export const ListPanePair = ({ list, page }: { list: ReactNode; page: ReactNode }) => {
  const { layout, width: room } = usePanes();
  const textScale = useTextScale();
  const { lead, start, gap, end } = columns(layout, room, LIST_WIDTH * textScale);
  const paired = layout.panes === PANES.TWO;
  const sides = { paddingStart: lead, paddingEnd: room - lead - start - gap - end };
  const outside = (paired ? layout.onFold : end < room) ? sides : undefined;
  return (
    <PanePairedContext value={paired}>
      <View testID={PANE_PART.PAIR} style={[styles.pair, { gap }, sides]}>
        {paired ? (
          <Pane key={PANE_PART.START} testID={PANE_PART.START} width={start} outside={outside}>
            {list}
          </Pane>
        ) : null}
        {/* Keyed, so the page keeps its state when the list joins it. */}
        <Pane key={PANE_PART.END} testID={PANE_PART.END} width={end} outside={outside}>
          {page}
        </Pane>
      </View>
    </PanePairedContext>
  );
};

const styles = StyleSheet.create({
  pair: { flex: 1, flexDirection: "row" },
  alone: { flex: 1, flexShrink: 1 },
});

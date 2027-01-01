import { use, type ReactElement, type ReactNode } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { PANES } from "@/constants/Panes";
import { PanePairedContext, PaneWidthContext } from "@/contexts/PaneWidthContext";
import { SideTabsRoomContext, type SideTabsRoom } from "@/contexts/SideTabsRoomContext";
import { usePanes } from "@/hooks/usePaneLayout";
import type { PaneLayout } from "@/utils/paneLayout";

/** What shows where only one pane fits. */
export const NARROW = { START: "start", END: "end", STACKED: "stacked" } as const;
export type Narrow = (typeof NARROW)[keyof typeof NARROW];

/** Test ids for the pair and its two panes; the panes' ids also key them. */
export const PANE_PART = {
  PAIR: "pane-pair",
  START: "pane-start",
  END: "pane-end",
} as const;

type Props = {
  start: ReactNode;
  /**
   * The end pane, or null to leave the start alone at any width. An element or
   * null, never `cond && <X />`: false would draw an empty pane.
   */
  end: ReactElement | null;
  narrow: Narrow;
  /** Give unused frame width to a detail that contains its own panes. */
  expandEnd?: boolean;
  /** Follows `narrow` even where two panes fit, for a screen that fills the width itself. */
  single?: boolean;
  /** Stacked panes share the height left over: two parts to the start, one to the end. */
  spread?: boolean;
};

type PaneProps = {
  width: number;
  style?: StyleProp<ViewStyle>;
  testID: typeof PANE_PART.START | typeof PANE_PART.END;
  /** The side that meets the other pane, where two show. */
  inner?: "paddingStart" | "paddingEnd";
  /** The frame's room outside the panes on a fold. */
  margin?: SideTabsRoom;
  children: ReactNode;
};

/** The room outside a pane that its bars' grounds run across. */
const roomBeside = (
  room: SideTabsRoom | null,
  { inner, margin }: Pick<PaneProps, "inner" | "margin">
): SideTabsRoom | null => {
  if (!room && !margin) return null;
  const sides = {
    paddingStart: (room?.paddingStart ?? 0) + (margin?.paddingStart ?? 0),
    paddingEnd: (room?.paddingEnd ?? 0) + (margin?.paddingEnd ?? 0),
  };
  // No window side lies between two panes.
  return inner ? { ...sides, [inner]: 0 } : sides;
};

// A native view of its own keeps a pane's content together for screen readers.
const Pane = ({ width, style, testID, inner, margin, children }: PaneProps) => {
  const room = roomBeside(use(SideTabsRoomContext), { inner, margin });
  return (
    <PaneWidthContext value={width}>
      <SideTabsRoomContext value={room}>
        <View testID={testID} collapsable={false} style={style}>
          {children}
        </View>
      </SideTabsRoomContext>
    </PaneWidthContext>
  );
};

/** Warns in development when the pair is not as wide as the frame it measured. */
const checkSpan = (room: number) =>
  __DEV__
    ? ({ nativeEvent }: LayoutChangeEvent) => {
        if (Math.abs(nativeEvent.layout.width - room) > 1) {
          console.warn(`PanePair is ${nativeEvent.layout.width} wide in a ${room} frame`);
        }
      }
    : undefined;

/** Where a pane alone stands in the frame. */
const loneSide = (layout: PaneLayout, room: number): { lead: number; width: number } => {
  if (layout.panes === PANES.ONE) return layout;
  return layout.onFold ? { lead: layout.lead, width: layout.start } : { lead: 0, width: room };
};

/**
 * Two panes where both fit, unless `single`; elsewhere `narrow` says what shows. The pair must
 * span the app's frame: it splits the frame's width, not its own box. Readers
 * and the Tab key go through the start pane, then the end pane.
 */
export const PanePair = ({
  start,
  end,
  narrow,
  expandEnd,
  single = false,
  spread = false,
}: Props) => {
  const { layout, width: room } = usePanes();
  const onLayout = checkSpan(room);
  // Both branches wrap in the same provider and key their panes by side, so a
  // change of panes keeps state.
  if (layout.panes === PANES.TWO && end !== null && !single) {
    const { onFold, start: startWidth, gap } = layout;
    const expands = expandEnd && !onFold;
    const lead = expands ? 0 : layout.lead;
    const endWidth = expands ? room - startWidth - gap : layout.end;
    const margin = onFold && {
      paddingStart: lead,
      paddingEnd: room - lead - startWidth - gap - endWidth,
    };
    return (
      <PanePairedContext value>
        <View
          testID={PANE_PART.PAIR}
          onLayout={onLayout}
          style={[styles.row, { paddingStart: lead, gap }]}>
          <Pane
            key={PANE_PART.START}
            testID={PANE_PART.START}
            inner="paddingEnd"
            margin={margin}
            width={startWidth}
            style={{ width: startWidth }}>
            {start}
          </Pane>
          <Pane
            key={PANE_PART.END}
            testID={PANE_PART.END}
            inner="paddingStart"
            margin={margin}
            width={endWidth}
            style={{ width: endWidth }}>
            {end}
          </Pane>
        </View>
      </PanePairedContext>
    );
  }

  // Stacked, both follow each other and the screen scrolls them together.
  const stacked = narrow === NARROW.STACKED && end !== null;
  const showsStart = end === null || narrow !== NARROW.END;
  const showsEnd = end !== null && narrow !== NARROW.START;
  const shares = stacked && spread;
  const startStyle = stacked ? shares && styles.startShare : styles.fill;
  const endStyle = stacked ? shares && styles.endShare : styles.fill;
  // Beside a fold, one pane keeps to one side: the start's where two would fit.
  const { lead, width } = loneSide(layout, room);
  const margin = width < room ? { paddingStart: lead, paddingEnd: room - lead - width } : undefined;
  return (
    <PanePairedContext value={false}>
      <View
        testID={PANE_PART.PAIR}
        onLayout={onLayout}
        style={[stacked ? shares && styles.grown : styles.row, margin]}>
        {showsStart ? (
          <Pane
            key={PANE_PART.START}
            testID={PANE_PART.START}
            margin={margin}
            width={width}
            style={startStyle}>
            {start}
          </Pane>
        ) : null}
        {showsEnd ? (
          <Pane
            key={PANE_PART.END}
            testID={PANE_PART.END}
            margin={margin}
            width={width}
            style={endStyle}>
            {end}
          </Pane>
        ) : null}
      </View>
    </PanePairedContext>
  );
};

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row" },
  grown: { flexGrow: 1 },
  startShare: { flexGrow: 2 },
  endShare: { flexGrow: 1 },
  // Yoga reuses the pane's last flex basis, its open width, when a fold changes
  // its style. Shrinking brings the pane back to the pair's width.
  fill: { flex: 1, flexShrink: 1 },
});

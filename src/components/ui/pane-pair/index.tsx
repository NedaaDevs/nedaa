import type { ReactElement, ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from "react-native";

import { PANES } from "@/constants/Panes";
import { PanePairedContext, PaneWidthContext } from "@/contexts/PaneWidthContext";
import { usePanes } from "@/hooks/usePaneLayout";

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
};

type PaneProps = {
  width: number;
  style?: ViewStyle;
  testID: typeof PANE_PART.START | typeof PANE_PART.END;
  children: ReactNode;
};

// A native view of its own keeps a pane's content together for screen readers.
const Pane = ({ width, style, testID, children }: PaneProps) => (
  <PaneWidthContext value={width}>
    <View testID={testID} collapsable={false} style={style}>
      {children}
    </View>
  </PaneWidthContext>
);

/** Warns in development when the pair is not as wide as the frame it measured. */
const checkSpan = (room: number) =>
  __DEV__
    ? ({ nativeEvent }: LayoutChangeEvent) => {
        if (Math.abs(nativeEvent.layout.width - room) > 1) {
          console.warn(`PanePair is ${nativeEvent.layout.width} wide in a ${room} frame`);
        }
      }
    : undefined;

/**
 * Two panes where both fit; elsewhere `narrow` says what shows. The pair must
 * span the app's frame: it splits the frame's width, not its own box. Readers
 * and the Tab key go through the start pane, then the end pane.
 */
export const PanePair = ({ start, end, narrow, expandEnd }: Props) => {
  const { layout, width: room } = usePanes();
  const onLayout = checkSpan(room);
  // Both branches wrap in the same provider and key their panes by side, so a
  // change of panes keeps state.
  if (layout.panes === PANES.TWO && end !== null) {
    const endWidth = expandEnd ? room - layout.start - layout.gap : layout.end;
    const lead = expandEnd ? 0 : layout.lead;
    return (
      <PanePairedContext value>
        <View
          testID={PANE_PART.PAIR}
          onLayout={onLayout}
          style={[styles.row, { paddingStart: lead, gap: layout.gap }]}>
          <Pane
            key={PANE_PART.START}
            testID={PANE_PART.START}
            width={layout.start}
            style={{ width: layout.start }}>
            {start}
          </Pane>
          <Pane
            key={PANE_PART.END}
            testID={PANE_PART.END}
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
  const fill = stacked ? undefined : styles.fill;
  return (
    <PanePairedContext value={false}>
      <View testID={PANE_PART.PAIR} onLayout={onLayout} style={stacked ? undefined : styles.row}>
        {showsStart ? (
          <Pane key={PANE_PART.START} testID={PANE_PART.START} width={room} style={fill}>
            {start}
          </Pane>
        ) : null}
        {showsEnd ? (
          <Pane key={PANE_PART.END} testID={PANE_PART.END} width={room} style={fill}>
            {end}
          </Pane>
        ) : null}
      </View>
    </PanePairedContext>
  );
};

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row" },
  fill: { flex: 1 },
});

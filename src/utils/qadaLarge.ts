import { BIG_SKY } from "@/constants/BigSky";
import { PANES } from "@/constants/Panes";
import { QADA_LARGE } from "@/constants/QadaLarge";
import { bigSkyColumn, GUTTERS, type BigSkyRoom } from "@/utils/bigSky";
import { narrowestPane, paneLayout, type PaneLayout } from "@/utils/paneLayout";

export type QadaLarge = {
  /** The days left, in points. */
  figure: number;
  /** The text size multiplier for the page. */
  text: number;
  /** The least height of the main button, in points. */
  button: number;
  /** One column with the ledger under the counter; null where it stands in its own pane. */
  stack: {
    /** The column's widest, its gutters included. */
    column: number;
    /** The widths of the figure's side and the button's. */
    counter: number;
    action: number;
  } | null;
};

const NO_INSETS = { left: 0, right: 0 } as const;

/** The Qada home's large layout for a window and a count's digits, or null where the room is lacking. */
export const qadaLarge = (
  room: BigSkyRoom,
  digits: number = QADA_LARGE.digit.least
): QadaLarge | null => {
  const wide = bigSkyColumn(room);
  if (!wide) return null;
  const { window, frame, textScale } = room;
  const panes = paneLayout({ width: frame, insets: NO_INSETS, textScale });
  const pane = window.width > window.height && panes.panes === PANES.TWO ? panes.start : null;
  const action = Math.round(wide.inner * QADA_LARGE.action);
  // Text grows only as far as the room still reads at the grown size.
  const fits =
    pane === null
      ? wide.inner / (BIG_SKY.leastFrame * textScale)
      : Math.min(pane / narrowestPane(textScale), window.height / BIG_SKY.leastHeight);
  const scale = Math.min(Math.max(fits, 1), QADA_LARGE.scale);
  const counter = pane === null ? wide.inner - QADA_LARGE.gap - action : pane - GUTTERS;
  return {
    figure: Math.floor(
      Math.min(
        window.height * QADA_LARGE.figure.share,
        QADA_LARGE.figure.most,
        counter / (QADA_LARGE.digit.share * Math.max(digits, QADA_LARGE.digit.least))
      )
    ),
    text: textScale * scale,
    button: Math.round(QADA_LARGE.button * scale),
    stack: pane === null ? { column: wide.column, counter, action } : null,
  };
};

/** Whether the Qada tab has room for the ledger, beside the counter or under it. */
export const showsQadaLedger = (panes: PaneLayout, large: QadaLarge | null): boolean =>
  panes.panes === PANES.TWO || large !== null;

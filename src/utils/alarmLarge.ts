import { ALARM_LARGE } from "@/constants/AlarmLarge";
import { RINGING_HALO, RINGING_TYPE } from "@/constants/AlarmRinging";
import { PANES } from "@/constants/Panes";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { bigSkyColumn, GUTTERS, type BigSkyRoom } from "@/utils/bigSky";
import type { PaneLayout } from "@/utils/paneLayout";

/** Sizes as multiples of a phone's, except the column. */
export type AlarmLarge = {
  /** Whether the controls or the task stand beside the ring, not under it. */
  beside: boolean;
  ring: number;
  /** The text scale inside the ring, the app's text size included. */
  text: number;
  /** The time's own size, which `text` multiplies. */
  time: number;
  /** A task's cards and pads. */
  board: number;
  /** The text scale on a task's board, the app's text size included. */
  boardText: number;
  /** The column's widest, in points. */
  column: number;
};

/** The largest text the boards are drawn for. */
const LARGEST_TEXT = Math.max(...Object.values(TEXT_SIZE_MULTIPLIERS));

const TIME_LEAST = ALARM_LARGE.timeLeast / RINGING_TYPE.TIME.fontSize;

/**
 * The ringing screen's large layout for a window, or null where the window lacks the room.
 * `clear` is the height between the system's bars.
 */
export const alarmLarge = (
  room: BigSkyRoom,
  panes: PaneLayout,
  clear: number
): AlarmLarge | null => {
  // Larger text keeps the large sizes, though two panes may no longer fit beside each other.
  if (!bigSkyColumn({ ...room, textScale: 1 })) return null;
  const { window, frame, textScale } = room;
  const split = panes.panes === PANES.TWO && window.width > window.height ? panes : null;
  const { ring: share, column: widest } = ALARM_LARGE;

  const column = split
    ? Math.min(split.end, widest.beside)
    : Math.min(frame - widest.outside, widest.stacked);
  const inside = (split ? Math.min(split.start, column) : column) - GUTTERS;
  const points = split
    ? Math.min(inside / RINGING_HALO.SCALE, window.height * share.tall.beside)
    : Math.min(
        inside / RINGING_HALO.SCALE,
        frame * share.across,
        window.height * share.tall.stacked,
        clear - share.under.fixed - share.under.text * textScale
      );
  const ring = Math.min(Math.max(points / RINGING_HALO.SIZE, 1), share.most);
  const text = ring * Math.min(textScale, ALARM_LARGE.words);
  const boardRoom = split ? Math.max(clear / ALARM_LARGE.boardTall, 1) : ring;
  const board = Math.min(ring, ALARM_LARGE.board, boardRoom);

  return {
    beside: split !== null,
    ring,
    text,
    // Sized by the ring alone, whatever the text size.
    time: Math.max(ALARM_LARGE.time * ring, TIME_LEAST) / text,
    board,
    boardText: Math.max(textScale, Math.min(textScale * board, LARGEST_TEXT)),
    column,
  };
};

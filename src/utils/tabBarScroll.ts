import { TAB_BAR_COLLAPSE } from "@/constants/TabBar";
import { TextSize, type TextSizeValue } from "@/enums/app";

/** The scroll view's events the bar listens to. */
export const SCROLL_EVENT = {
  BEGIN_DRAG: "beginDrag",
  SCROLL: "scroll",
  END_DRAG: "endDrag",
  MOMENTUM_BEGIN: "momentumBegin",
  MOMENTUM_END: "momentumEnd",
} as const;

export type ScrollEventType = (typeof SCROLL_EVENT)[keyof typeof SCROLL_EVENT];

/** What the bar does after an event. */
export const BAR_COMMAND = {
  NONE: "none",
  COLLAPSE: "collapse",
  EXPAND: "expand",
  /** Opens once the list has rested; a new scroll replaces it. */
  REST: "rest",
  /** Keeps the bar closed, replacing a pending open. */
  HOLD: "hold",
} as const;

export type BarCommand = (typeof BAR_COMMAND)[keyof typeof BAR_COMMAND];

export type ScrollEvent = {
  type: ScrollEventType;
  offset: number;
  contentHeight: number;
  viewportHeight: number;
  /** A clock in ms; only differences are read. */
  now: number;
};

/** The bar's state the scroll reads: closed, and when a pending open fires. */
export type BarState = { collapsed: boolean; restUntil: number };

/** One scroll view's own reading of its scroll. */
export type ScrollTrack = {
  /** A finger is on the list. */
  dragging: boolean;
  /** A fling the finger started still coasts. */
  coasting: boolean;
  /** When the finger last lifted; a glide soon after is its fling. */
  releasedAt: number;
  last: number;
  /** Where the current direction began. */
  turn: number;
  direction: number;
};

export const START_TRACK: ScrollTrack = {
  dragging: false,
  coasting: false,
  releasedAt: Number.NEGATIVE_INFINITY,
  last: 0,
  turn: 0,
  direction: 0,
};

const step = (track: ScrollTrack, command: BarCommand) => {
  "worklet";
  return { track, command };
};

/** Reads one scroll event: what the bar does, and the scroll's new reading. */
export const stepTabBarScroll = (
  track: ScrollTrack,
  event: ScrollEvent,
  bar: BarState
): { track: ScrollTrack; command: BarCommand } => {
  "worklet";
  const { TOP_OFFSET, COLLAPSE_TRAVEL, EXPAND_TRAVEL, SHORT_CONTENT_SLACK, FLING_GRACE_MS } =
    TAB_BAR_COLLAPSE;
  const pending = !bar.collapsed && bar.restUntil > event.now;
  // A new scroll inside the rest delay keeps the bar closed.
  const held = pending ? BAR_COMMAND.HOLD : BAR_COMMAND.NONE;
  const closed = bar.collapsed || pending;
  const rest = bar.collapsed ? BAR_COMMAND.REST : BAR_COMMAND.NONE;
  const cleared = { ...track, releasedAt: Number.NEGATIVE_INFINITY };

  switch (event.type) {
    case SCROLL_EVENT.BEGIN_DRAG: {
      const turn = event.offset;
      // A touch that catches a fling ends that fling.
      return step(
        { ...cleared, dragging: true, coasting: false, last: turn, turn, direction: 0 },
        held
      );
    }
    case SCROLL_EVENT.END_DRAG:
      return step({ ...track, dragging: false, releasedAt: event.now }, rest);
    case SCROLL_EVENT.MOMENTUM_BEGIN:
      // Only a fling the finger started counts; a programmatic glide does not.
      if (event.now - track.releasedAt > FLING_GRACE_MS) return step(cleared, BAR_COMMAND.NONE);
      return step({ ...cleared, coasting: true }, held);
    case SCROLL_EVENT.MOMENTUM_END:
      // A fling a touch caught has already ended; the drag stays in charge.
      if (!track.coasting) return step(cleared, BAR_COMMAND.NONE);
      return step({ ...cleared, coasting: false }, rest);
  }

  const offset = event.offset;
  if (offset <= TOP_OFFSET) {
    const opened = { ...track, last: offset, turn: offset, direction: 0 };
    return step(opened, closed ? BAR_COMMAND.EXPAND : BAR_COMMAND.NONE);
  }
  if (!track.dragging && !track.coasting) return step({ ...track, last: offset }, BAR_COMMAND.NONE);

  const moved = offset - track.last;
  const direction = Math.sign(moved) || track.direction;
  const turn = direction !== track.direction ? track.last : track.turn;
  const next = { ...track, last: offset, turn, direction };
  const travel = (offset - turn) * direction;

  if (direction < 0 && closed && travel >= EXPAND_TRAVEL) return step(next, BAR_COMMAND.EXPAND);
  if (pending) return step(next, BAR_COMMAND.HOLD);
  const tall = event.contentHeight > event.viewportHeight + SHORT_CONTENT_SLACK;
  if (direction > 0 && !closed && tall && travel >= COLLAPSE_TRAVEL)
    return step(next, BAR_COMMAND.COLLAPSE);
  return step(next, BAR_COMMAND.NONE);
};

/** The app's text sizes at which the bar keeps its labels. */
const LABELLED_TEXT_SIZES: readonly TextSizeValue[] = [TextSize.XLARGE, TextSize.MAX];

type MayCollapse = {
  screenReader: boolean;
  textSize: TextSizeValue;
  /** The system's font scale. */
  fontScale: number;
  /** A screen holds the bar hidden. */
  covered: boolean;
  /** The focused tab shows no bar. */
  hidden: boolean;
  /** The keyboard is up. */
  keyboard: boolean;
};

/** Whether the bar may close at all; when not, it stays open. */
export const tabBarMayCollapse = ({
  screenReader,
  textSize,
  fontScale,
  covered,
  hidden,
  keyboard,
}: MayCollapse): boolean =>
  !screenReader &&
  !keyboard &&
  !covered &&
  !hidden &&
  !LABELLED_TEXT_SIZES.includes(textSize) &&
  fontScale < TAB_BAR_COLLAPSE.FONT_SCALE_LIMIT;

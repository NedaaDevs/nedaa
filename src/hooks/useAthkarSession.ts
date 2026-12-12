import { useEffect, useState } from "react";

import type { StepDirection } from "@/constants/AthkarFocus";
import { SESSION_STATUS, type SessionStatus } from "@/constants/AthkarSession";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import {
  nextOpenIndex,
  positionMarks,
  textAt,
  type Counts,
  type PositionMark,
  type SessionItem,
} from "@/utils/athkarSession";
import type { DhikrText } from "@/utils/athkarText";

export type AthkarSession = {
  status: SessionStatus;
  items: readonly SessionItem[];
  counts: Counts;
  /** Null when the session is not ready. */
  index: number | null;
  current: {
    item: SessionItem;
    /** Names the text the count has reached; a group's next text has another. */
    textId: string;
    text: DhikrText;
    count: number;
    target: number;
    done: boolean;
    /** Audio is on this dhikr and counts it; taps do not. */
    audioOwnsCount: boolean;
  } | null;
  /** The dhikr the session opens after this one; null on the last open one. */
  next: { text: DhikrText } | null;
  marks: readonly PositionMark[];
  canUndo: boolean;
  /**
   * A tap counts: a repeat is left and audio does not own the count. The pause
   * before a move always holds a finished dhikr, so it closes the tap too.
   */
  canTap: boolean;
  advancePending: boolean;
  /** Counts the session's own moves to the next dhikr; a move by hand leaves it. */
  arrivals: number;
  /** Whether the session has a dhikr on each side of the place. */
  canStep: { previous: boolean; next: boolean };
  /**
   * On a finished session, takes back the last count: the place keeps the
   * dhikr finished last, so the session reopens on it. Null otherwise.
   */
  undoLast: (() => void) | null;
  add: () => void;
  /** Adds up to `by`, stopping at the target. */
  addMany: (by: number) => void;
  undo: () => void;
  jumpTo: (index: number) => void;
  /** Moves one dhikr in session order, finished ones included. */
  step: (by: StepDirection) => void;
};

/** What the engine reads a session through: one source's dhikr, counts, place and actions. */
export type SessionPort = {
  /** The source's dhikr and the day's counts are in memory. */
  ready: boolean;
  items: readonly SessionItem[];
  counts: Counts;
  index: number;
  advancePending: boolean;
  arrivals: number;
  /** Audio counts this dhikr; taps do not. */
  audioOwnsCount: (id: string) => boolean;
  add: (id: string) => void;
  addMany: (id: string, by: number) => void;
  /** With `day`, an undo for that day only. */
  undo: (id: string, day?: number) => void;
  /** The day the counts belong to, where the source keeps days. */
  day?: number | null;
  /** An index outside the session changes nothing. */
  jumpTo: (index: number) => void;
  flush: () => Promise<void>;
  syncDay: () => Promise<void>;
};

/** A load that ended without a session, and the way to try it again. */
export type SessionLoad = {
  settled: boolean;
  /** Absent where trying again cannot bring a session. */
  retry?: () => void;
};

/** A session over one source: the place, the counts and the three things a person does. */
export const useAthkarSession = (port: SessionPort): AthkarSession => {
  const { items, counts, advancePending, flush, syncDay } = port;
  const { isActive, becameActiveAt } = useAppVisibility();

  // The count write waits for taps to settle; the app may not get that long.
  useEffect(() => {
    if (!isActive) void flush();
  }, [isActive, flush]);
  useEffect(() => () => void flush(), [flush]);

  // The day may have changed while the app was away.
  useEffect(() => {
    if (becameActiveAt) void syncDay();
  }, [becameActiveAt, syncDay]);

  const allDone = items.every((item) => (counts[item.id] ?? 0) >= item.target);

  const status = !port.ready
    ? SESSION_STATUS.LOADING
    : allDone && !advancePending
      ? SESSION_STATUS.DONE
      : SESSION_STATUS.READY;

  const index =
    status === SESSION_STATUS.READY ? (port.index < items.length ? port.index : 0) : null;
  const item = index === null ? null : items[index];
  const count = item ? Math.min(counts[item.id] ?? 0, item.target) : 0;
  const nextIndex = index === null ? null : nextOpenIndex(items, counts, index);
  const shown = item && textAt(item, counts);
  const audioOwnsCount = item ? port.audioOwnsCount(item.id) : false;
  // The undo is for the finish just made: a return to the app or a new day
  // ends it. Keyed on the return, not the state: a mount can't tell it.
  const [undoSince, setUndoSince] = useState(becameActiveAt);
  const [countDay, setCountDay] = useState(port.day);
  if (status === SESSION_STATUS.READY && (undoSince !== becameActiveAt || countDay !== port.day)) {
    setUndoSince(becameActiveAt);
    setCountDay(port.day);
  }
  const undoOpen = undoSince === becameActiveAt && countDay === port.day;

  const finishedLast = status === SESSION_STATUS.DONE ? items[port.index] : undefined;
  const undoLast =
    undoOpen && finishedLast && (counts[finishedLast.id] ?? 0) > 0
      ? () => port.undo(finishedLast.id, countDay ?? undefined)
      : null;

  return {
    status,
    items,
    counts,
    index,
    current: item &&
      shown && {
        item,
        textId: shown.id,
        text: shown.text,
        count,
        target: item.target,
        done: count >= item.target,
        audioOwnsCount,
      },
    next: nextIndex === null ? null : { text: textAt(items[nextIndex], counts).text },
    marks: positionMarks(items, counts, index),
    canUndo: count > 0,
    canTap: item !== null && !audioOwnsCount && count < item.target,
    advancePending,
    arrivals: port.arrivals,
    canStep: {
      previous: index !== null && index > 0,
      next: index !== null && index < items.length - 1,
    },
    undoLast,
    add: () => item && port.add(item.id),
    addMany: (by) => item && port.addMany(item.id, by),
    undo: () => item && port.undo(item.id),
    jumpTo: port.jumpTo,
    step: (by) => index !== null && port.jumpTo(index + by),
  };
};

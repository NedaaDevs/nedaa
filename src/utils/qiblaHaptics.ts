import { QiblaHapticEventKind, QiblaTickLevel, type QiblaTickLevelValue } from "@/enums/compass";
import { ALIGNED_ENTER_THRESHOLD, ALIGNED_EXIT_THRESHOLD, angleDifference } from "@/utils/compass";

/** Tick steps in degrees of offset; they tighten toward the Qibla. */
export const QIBLA_HAPTICS = {
  /** Beyond this offset, a tick every FAR_STEP. */
  FAR_FROM: 45,
  FAR_STEP: 15,
  /** From NEAR_FROM out to FAR_FROM, a tick every NEAR_STEP. */
  NEAR_FROM: 15,
  NEAR_STEP: 5,
  /** From the lock edge out to NEAR_FROM, a tick every CLOSE_STEP. */
  CLOSE_STEP: 2.5,
  /** A plain compass with no Qibla ticks on the cardinal and ordinal points. */
  PLAIN_STEP: 45,
  /** A step counts as crossed once the heading clears it by more than this. */
  EDGE_MARGIN: 1,
  /** A fast spin plays at most one tick per interval; the lock is exempt. */
  MIN_TICK_INTERVAL_MS: 50,
} as const;

export type QiblaHapticEvent =
  | { kind: typeof QiblaHapticEventKind.TICK; level: QiblaTickLevelValue }
  | { kind: typeof QiblaHapticEventKind.LOCK };

export type QiblaHapticState = {
  /** The step grid the cell counts on; null before the first sample. */
  grid: readonly number[] | null;
  cell: number;
  locked: boolean;
  /** False from a lock until the heading leaves the exit band. */
  armed: boolean;
  lastTickAt: number;
};

export const INITIAL_QIBLA_HAPTIC_STATE: QiblaHapticState = {
  grid: null,
  cell: 0,
  locked: false,
  armed: true,
  lastTickAt: Number.NEGATIVE_INFINITY,
};

/** Every multiple of the step in (-180, 180]. */
const evenGrid = (step: number): number[] => {
  const boundaries: number[] = [];
  for (let b = 180; b > -180; b -= step) boundaries.unshift(b);
  return boundaries;
};

/** The graded grid: 15° far out, 5° near, 2.5° close, mirrored. */
const gradedGrid = (): number[] => {
  const { FAR_FROM, FAR_STEP, NEAR_FROM, NEAR_STEP, CLOSE_STEP } = QIBLA_HAPTICS;
  const positive: number[] = [];
  for (let b = ALIGNED_ENTER_THRESHOLD; b < NEAR_FROM; b += CLOSE_STEP) positive.push(b);
  for (let b = NEAR_FROM; b < FAR_FROM; b += NEAR_STEP) positive.push(b);
  for (let b = FAR_FROM; b <= 180; b += FAR_STEP) positive.push(b);
  const negative = positive.filter((b) => b < 180).map((b) => -b);
  return [...negative.reverse(), ...positive];
};

// The tick grids: graded toward the Qibla, rough, or plain (no Qibla).
const GRADED: readonly number[] = gradedGrid();
const ROUGH: readonly number[] = evenGrid(QIBLA_HAPTICS.FAR_STEP);
const PLAIN: readonly number[] = evenGrid(QIBLA_HAPTICS.PLAIN_STEP);

/** Offset of the heading from the anchor, in (-180, 180]. */
const offsetFrom = (anchor: number, heading: number): number => {
  const offset = angleDifference(anchor, heading);
  return offset <= -180 ? offset + 360 : offset;
};

/** Cell index: how many boundaries lie below the offset. */
const cellOf = (boundaries: readonly number[], offset: number): number => {
  let cell = 0;
  while (cell < boundaries.length && boundaries[cell] < offset) cell += 1;
  return cell;
};

const levelFor = (offset: number, graded: boolean): QiblaTickLevelValue => {
  const distance = Math.abs(offset);
  if (!graded || distance > QIBLA_HAPTICS.FAR_FROM) return QiblaTickLevel.FAR;
  return distance > QIBLA_HAPTICS.NEAR_FROM ? QiblaTickLevel.NEAR : QiblaTickLevel.CLOSE;
};

/** The new cell once the heading clears the crossed step by the margin. */
const settledCell = (boundaries: readonly number[], offset: number, previous: number): number => {
  const raw = cellOf(boundaries, offset);
  if (raw === previous) return previous;
  // Cells form a ring (the 180 boundary joins the last to the first).
  const ring = boundaries.length + 1;
  const forward = (raw - previous + ring) % ring <= ring / 2;
  const pulledBack = forward
    ? offset - QIBLA_HAPTICS.EDGE_MARGIN
    : offset + QIBLA_HAPTICS.EDGE_MARGIN;
  return cellOf(boundaries, offsetFrom(0, pulledBack));
};

/** The lock re-arms once the heading is past the exit band of the Qibla. */
const rearmed = (armed: boolean, heading: number, target: number | null): boolean =>
  armed || (target !== null && Math.abs(offsetFrom(target, heading)) > ALIGNED_EXIT_THRESHOLD);

type StepInput = {
  heading: number;
  /** Qibla bearing; null on a plain compass. */
  target: number | null;
  /** True only when the reading is trusted enough to imply alignment. */
  graded: boolean;
  now: number;
  previous: QiblaHapticState;
};

/** One heading sample in, at most one event out; the caller keeps state. */
export const stepQiblaHaptics = ({
  heading,
  target,
  graded,
  now,
  previous,
}: StepInput): { state: QiblaHapticState; event: QiblaHapticEvent | null } => {
  const canLock = graded && target !== null;
  const grid = target === null ? PLAIN : canLock ? GRADED : ROUGH;
  const offset = offsetFrom(canLock ? target : 0, heading);
  const fresh = previous.grid !== grid;
  // The arming survives a new grid, so a trust change cannot replay the lock.
  const base = fresh
    ? { ...INITIAL_QIBLA_HAPTIC_STATE, lastTickAt: previous.lastTickAt, armed: previous.armed }
    : previous;

  // Lock: one pulse on entry, held until the wider exit band is left.
  const distance = Math.abs(offset);
  const armedBefore = rearmed(base.armed, heading, target);
  const locked =
    canLock &&
    (base.locked ? distance <= ALIGNED_EXIT_THRESHOLD : distance <= ALIGNED_ENTER_THRESHOLD);
  const armed = locked ? false : armedBefore;
  // A new grid, the lock and its release re-seed the cell without a tick.
  if (fresh || locked || base.locked) {
    const state = { ...base, grid, cell: cellOf(grid, offset), locked, armed };
    const entered = locked && !base.locked && armedBefore;
    return { state, event: entered ? { kind: QiblaHapticEventKind.LOCK } : null };
  }

  const cell = settledCell(grid, offset, base.cell);
  if (cell === base.cell) return { state: { ...base, armed }, event: null };
  const state = { ...base, cell, armed };
  if (now - base.lastTickAt < QIBLA_HAPTICS.MIN_TICK_INTERVAL_MS) return { state, event: null };
  return {
    state: { ...state, lastTickAt: now },
    event: { kind: QiblaHapticEventKind.TICK, level: levelFor(offset, canLock) },
  };
};

/** The state while haptics are paused: cleared, but the arming is kept. */
export const pauseQiblaHaptics = ({
  heading,
  target,
  previous,
}: Pick<StepInput, "heading" | "target" | "previous">): QiblaHapticState => ({
  ...INITIAL_QIBLA_HAPTIC_STATE,
  armed: rearmed(previous.armed, heading, target),
});

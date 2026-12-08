import {
  QiblaGuidanceKind,
  QiblaTrustLevel,
  QiblaTurnSide,
  type QiblaTurnSideValue,
} from "@/enums/compass";
import {
  ALIGNED_ENTER_THRESHOLD,
  ALIGNED_EXIT_THRESHOLD,
  angleDifference,
  canProvideAlignmentFeedback,
  isBoundedHeadingError,
} from "@/utils/compass";

export type QiblaGuidance =
  | {
      kind: typeof QiblaGuidanceKind.TURN;
      side: QiblaTurnSideValue;
      degrees: number;
    }
  | { kind: typeof QiblaGuidanceKind.AROUND; degrees: number }
  | { kind: typeof QiblaGuidanceKind.ALIGNED }
  | { kind: typeof QiblaGuidanceKind.CLOSE };

/** Behind the person the shorter side flips with jitter, so it is not named. */
export const TURN_AROUND_ENTER_DEGREES = 150;
export const TURN_AROUND_EXIT_DEGREES = 140;

type GuidanceInput = {
  heading: number;
  qiblaDirection: number;
  /** The combined error allows claiming the person faces the Qibla. */
  canAlign: boolean;
  /** The last guidance; each band holds until the heading clears its edge. */
  previous: QiblaGuidance | null;
};

/** Aligned or close: the dial shows the Qibla hero instead of a turn. */
export const isQiblaBand = (
  guidance: QiblaGuidance | null
): guidance is Extract<
  QiblaGuidance,
  { kind: typeof QiblaGuidanceKind.ALIGNED | typeof QiblaGuidanceKind.CLOSE }
> => guidance?.kind === QiblaGuidanceKind.ALIGNED || guidance?.kind === QiblaGuidanceKind.CLOSE;

/** Which way to turn; claiming the person faces it needs `canAlign`. */
export const getQiblaGuidance = ({
  heading,
  qiblaDirection,
  canAlign,
  previous,
}: GuidanceInput): QiblaGuidance => {
  const offset = angleDifference(heading, qiblaDirection);
  const distance = Math.abs(offset);
  const bandEdge = isQiblaBand(previous) ? ALIGNED_EXIT_THRESHOLD : ALIGNED_ENTER_THRESHOLD;
  if (distance <= bandEdge) {
    return canAlign ? { kind: QiblaGuidanceKind.ALIGNED } : { kind: QiblaGuidanceKind.CLOSE };
  }

  const degrees = Math.round(distance);
  const aroundEdge =
    previous?.kind === QiblaGuidanceKind.AROUND
      ? TURN_AROUND_EXIT_DEGREES
      : TURN_AROUND_ENTER_DEGREES;
  if (distance >= aroundEdge) return { kind: QiblaGuidanceKind.AROUND, degrees };

  return {
    kind: QiblaGuidanceKind.TURN,
    side: offset > 0 ? QiblaTurnSide.RIGHT : QiblaTurnSide.LEFT,
    degrees,
  };
};

export type QiblaTrust =
  | { level: typeof QiblaTrustLevel.GOOD; degrees: number }
  | { level: typeof QiblaTrustLevel.LOW; degrees: number | null }
  | { level: typeof QiblaTrustLevel.UNKNOWN | typeof QiblaTrustLevel.CALIBRATE; degrees: null };

type TrustInput = {
  /** Null, negative or the 180 sentinel: the platform gave no bound. */
  headingAccuracyDegrees: number | null;
  bearingUncertaintyDegrees: number;
  calibrating?: boolean;
};

/** How far to trust a reading; good is the rule behind the alignment claim. */
export const getQiblaTrust = ({
  headingAccuracyDegrees,
  bearingUncertaintyDegrees,
  calibrating = false,
}: TrustInput): QiblaTrust => {
  if (calibrating) return { level: QiblaTrustLevel.CALIBRATE, degrees: null };
  if (!isBoundedHeadingError(headingAccuracyDegrees)) {
    return { level: QiblaTrustLevel.UNKNOWN, degrees: null };
  }

  const combined = headingAccuracyDegrees + bearingUncertaintyDegrees;
  // At least 1: a sensor that reports 0 is not exact.
  const degrees = Number.isFinite(combined) ? Math.max(1, Math.ceil(combined)) : null;
  // Good needs finite errors, so it always carries a figure.
  if (
    degrees !== null &&
    canProvideAlignmentFeedback(headingAccuracyDegrees, bearingUncertaintyDegrees)
  ) {
    return { level: QiblaTrustLevel.GOOD, degrees };
  }
  return { level: QiblaTrustLevel.LOW, degrees };
};

/** Thinner hides under the bearing line; wider hides the dial. */
export const QIBLA_WEDGE_MIN_HALF_WIDTH_DEGREES = 3;
export const QIBLA_WEDGE_MAX_HALF_WIDTH_DEGREES = 45;

/** Half the angle the Qibla wedge spans, or null when the error has no figure. */
export const getQiblaWedgeHalfWidth = (trust: QiblaTrust): number | null => {
  if (trust.degrees === null) return null;
  return Math.min(
    Math.max(trust.degrees, QIBLA_WEDGE_MIN_HALF_WIDTH_DEGREES),
    QIBLA_WEDGE_MAX_HALF_WIDTH_DEGREES
  );
};

const SPOKEN_STEP_DEGREES = 10;
/** How far past a step's edge the turn goes before the spoken step moves. */
const SPOKEN_EDGE_MARGIN_DEGREES = 2;

/** Spoken in 10° steps, held near an edge so noise does not flip it. */
export const getSpokenTurnDegrees = (degrees: number, previous: number | null): number => {
  const step = Math.max(
    SPOKEN_STEP_DEGREES,
    Math.round(degrees / SPOKEN_STEP_DEGREES) * SPOKEN_STEP_DEGREES
  );
  if (previous === null || step === previous) return step;
  const held = Math.abs(degrees - previous) < SPOKEN_STEP_DEGREES / 2 + SPOKEN_EDGE_MARGIN_DEGREES;
  return held ? previous : step;
};

import { QiblaGuidanceKind, QiblaTrustLevel, QiblaTurnSide } from "@/enums/compass";
import {
  canProvideAlignmentFeedback,
  INVALID_HEADING_ERROR_DEGREES,
  MAX_ALIGNMENT_COMBINED_ERROR_DEGREES,
} from "@/utils/compass";
import {
  getQiblaGuidance,
  getQiblaTrust,
  getQiblaWedgeHalfWidth,
  getSpokenTurnDegrees,
  QIBLA_WEDGE_MAX_HALF_WIDTH_DEGREES,
  QIBLA_WEDGE_MIN_HALF_WIDTH_DEGREES,
  type QiblaGuidance,
} from "@/utils/qiblaGuidance";

const QIBLA = 244;

const guide = (heading: number, canAlign = true, previous: QiblaGuidance | null = null) =>
  getQiblaGuidance({ heading, qiblaDirection: QIBLA, canAlign, previous });

describe("getQiblaGuidance", () => {
  it.each([
    // heading, expected side, expected degrees
    [200, QiblaTurnSide.RIGHT, 44],
    [230, QiblaTurnSide.RIGHT, 14],
    [280, QiblaTurnSide.LEFT, 36],
    [300, QiblaTurnSide.LEFT, 56],
    // Across north: 244 is 104 clockwise from 140 and 124 anticlockwise from 8.
    [140, QiblaTurnSide.RIGHT, 104],
    [8, QiblaTurnSide.LEFT, 124],
  ])("from %s° turns %s by %s°", (heading, side, degrees) => {
    expect(guide(heading)).toEqual({ kind: QiblaGuidanceKind.TURN, side, degrees });
  });

  it("rounds the turn to whole degrees", () => {
    expect(guide(QIBLA - 32.4)).toEqual({
      kind: QiblaGuidanceKind.TURN,
      side: QiblaTurnSide.RIGHT,
      degrees: 32,
    });
  });

  it.each([
    [QIBLA + 180, 180],
    [QIBLA + 150, 150],
    [QIBLA - 160, 160],
  ])("from %s° says turn around, with no side, %s° away", (heading, degrees) => {
    expect(guide(heading)).toEqual({ kind: QiblaGuidanceKind.AROUND, degrees });
  });

  it("holds turn around until the person is well past its edge", () => {
    const around = guide(QIBLA + 150);
    expect(guide(QIBLA + 145, true, around).kind).toBe(QiblaGuidanceKind.AROUND);
    expect(guide(QIBLA + 135, true, around)).toEqual({
      kind: QiblaGuidanceKind.TURN,
      side: QiblaTurnSide.LEFT,
      degrees: 135,
    });
  });

  it.each([0, 3, -5, 5])("is aligned %s° off when alignment can be claimed", (offset) => {
    expect(guide(QIBLA + offset)).toEqual({ kind: QiblaGuidanceKind.ALIGNED });
  });

  it.each([0, 4, -5])("is only close %s° off when alignment cannot be claimed", (offset) => {
    expect(guide(QIBLA + offset, false)).toEqual({ kind: QiblaGuidanceKind.CLOSE });
  });

  it("enters the band at 5° and leaves it past 8°", () => {
    expect(guide(QIBLA + 7).kind).toBe(QiblaGuidanceKind.TURN);
    const aligned = guide(QIBLA + 2);
    expect(guide(QIBLA + 7, true, aligned).kind).toBe(QiblaGuidanceKind.ALIGNED);
    expect(guide(QIBLA - 8, true, aligned).kind).toBe(QiblaGuidanceKind.ALIGNED);
    expect(guide(QIBLA + 9, true, aligned).kind).toBe(QiblaGuidanceKind.TURN);
  });

  it("keeps the band when trust drops inside it", () => {
    const aligned = guide(QIBLA + 2);
    expect(guide(QIBLA + 7, false, aligned)).toEqual({ kind: QiblaGuidanceKind.CLOSE });
  });
});

describe("getQiblaTrust", () => {
  it("is unknown for a heading the platform did not bound", () => {
    for (const accuracy of [null, -1, Number.NaN, INVALID_HEADING_ERROR_DEGREES]) {
      expect(
        getQiblaTrust({ headingAccuracyDegrees: accuracy, bearingUncertaintyDegrees: 1 })
      ).toEqual({ level: QiblaTrustLevel.UNKNOWN, degrees: null });
    }
  });

  it("asks for calibration over any figure while calibrating", () => {
    expect(
      getQiblaTrust({ headingAccuracyDegrees: 50, bearingUncertaintyDegrees: 0, calibrating: true })
    ).toEqual({ level: QiblaTrustLevel.CALIBRATE, degrees: null });
  });

  it("never reports a figure below one degree", () => {
    expect(getQiblaTrust({ headingAccuracyDegrees: 0, bearingUncertaintyDegrees: 0 })).toEqual({
      level: QiblaTrustLevel.GOOD,
      degrees: 1,
    });
  });

  it("reports the combined error, rounded up", () => {
    expect(getQiblaTrust({ headingAccuracyDegrees: 7.2, bearingUncertaintyDegrees: 0.4 })).toEqual({
      level: QiblaTrustLevel.GOOD,
      degrees: 8,
    });
    expect(getQiblaTrust({ headingAccuracyDegrees: 20, bearingUncertaintyDegrees: 1.5 })).toEqual({
      level: QiblaTrustLevel.LOW,
      degrees: 22,
    });
  });

  it("is low with no figure when the location cannot bound the bearing", () => {
    expect(
      getQiblaTrust({
        headingAccuracyDegrees: 5,
        bearingUncertaintyDegrees: Number.POSITIVE_INFINITY,
      })
    ).toEqual({ level: QiblaTrustLevel.LOW, degrees: null });
  });

  // Good trust and the alignment claim are one rule, so both run on one table.
  it.each([
    [0, 0],
    [8, 0.5],
    [14.9, 0.1],
    [MAX_ALIGNMENT_COMBINED_ERROR_DEGREES, 0],
    [15, 0.01],
    [20, 0],
    [29, 3],
    [5, 11],
  ])("is good exactly when alignment can be claimed (%s° + %s°)", (heading, bearing) => {
    const trust = getQiblaTrust({
      headingAccuracyDegrees: heading,
      bearingUncertaintyDegrees: bearing,
    });
    expect(trust.level === QiblaTrustLevel.GOOD).toBe(
      canProvideAlignmentFeedback(heading, bearing)
    );
  });
});

describe("getQiblaWedgeHalfWidth", () => {
  it("draws no wedge without a figure", () => {
    expect(getQiblaWedgeHalfWidth({ level: QiblaTrustLevel.UNKNOWN, degrees: null })).toBeNull();
    expect(getQiblaWedgeHalfWidth({ level: QiblaTrustLevel.CALIBRATE, degrees: null })).toBeNull();
    expect(getQiblaWedgeHalfWidth({ level: QiblaTrustLevel.LOW, degrees: null })).toBeNull();
  });

  it.each([
    [1, QIBLA_WEDGE_MIN_HALF_WIDTH_DEGREES],
    [8, 8],
    [22, 22],
    [90, QIBLA_WEDGE_MAX_HALF_WIDTH_DEGREES],
  ])("spans the error %s° as a half-width of %s°", (degrees, expected) => {
    expect(getQiblaWedgeHalfWidth({ level: QiblaTrustLevel.GOOD, degrees })).toBe(expected);
  });
});

describe("getSpokenTurnDegrees", () => {
  it.each([
    [1, 10],
    [9, 10],
    [14, 10],
    [15, 20],
    [32, 30],
    [104, 100],
    [178, 180],
  ])("speaks %s° as %s°", (degrees, spoken) => {
    expect(getSpokenTurnDegrees(degrees, null)).toBe(spoken);
  });

  it.each([
    // Noise at the 25° edge keeps the step it had.
    [24.9, 20, 20],
    [25.1, 20, 20],
    [26.9, 20, 20],
    [23.1, 30, 30],
    // Past the edge by 2°, the step moves.
    [27.1, 20, 30],
    [22.9, 30, 20],
    // A big turn moves at once.
    [44, 20, 40],
  ])("speaks %s° after %s° as %s°", (degrees, previous, spoken) => {
    expect(getSpokenTurnDegrees(degrees, previous)).toBe(spoken);
  });
});

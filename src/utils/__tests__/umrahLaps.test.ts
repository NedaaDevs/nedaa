import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import { SAI_DIRECTION, UMRAH_COUNTED_RITE, UMRAH_STAGE, type StageId } from "@/enums/umrah";
import type { ActiveProgress } from "@/types/umrah";
import {
  fromLapPages,
  lapUnderWay,
  lapsCounted,
  noLaps,
  saiDirectionOf,
  type ProgressV1,
} from "@/utils/umrahLaps";
import { stageAt, stepAt } from "@/test-helpers/umrahStages";

const UPDATED = "2026-11-24T18:40:00.000Z";

/** An Umrah as version 1 stored it, on a page of the old guide. */
const v1 = (stage: StageId, page: number): ProgressV1 => ({
  currentStageIndex: stageAt(stage),
  currentStepIndex: page,
  completedStages: UMRAH_STAGES.slice(0, stageAt(stage)).map((s) => s.id),
  checklistState: {},
  visits: [],
  openVisit: null,
  legacyStartedAt: null,
  updatedAt: UPDATED,
});

const counted = (progress: ActiveProgress) => ({
  step: progress.currentStepIndex,
  tawaf: progress.laps.tawaf.length,
  sai: progress.laps.sai.length,
});

describe("the way a Sa'i lap runs", () => {
  it.each([
    [1, SAI_DIRECTION.SAFA_TO_MARWA],
    [2, SAI_DIRECTION.MARWA_TO_SAFA],
    [3, SAI_DIRECTION.SAFA_TO_MARWA],
    [6, SAI_DIRECTION.MARWA_TO_SAFA],
    [7, SAI_DIRECTION.SAFA_TO_MARWA],
  ])("runs lap %i %s", (lap, direction) => {
    expect(saiDirectionOf(lap)).toBe(direction);
  });
});

describe("the lap under way", () => {
  it.each([
    [1, 0],
    [4, 3],
    [7, 6],
  ])("is lap %i after %i counted", (lap, done) => {
    expect(lapUnderWay(done)).toBe(lap);
  });

  it("is none once all seven are counted", () => {
    expect(lapUnderWay(7)).toBeNull();
  });
});

describe("a rite's counted laps", () => {
  it("counts each rite apart", () => {
    const progress = {
      ...fromLapPages(v1(UMRAH_STAGE.SAI, 0)),
      laps: {
        ...noLaps(),
        [UMRAH_COUNTED_RITE.SAI]: ["2026-11-24T19:00:00.000Z", "2026-11-24T19:06:00.000Z"],
      },
    };
    expect(lapsCounted(progress, UMRAH_COUNTED_RITE.SAI)).toBe(2);
    expect(lapsCounted(progress, UMRAH_COUNTED_RITE.TAWAF)).toBe(0);
  });
});

describe("an Umrah stored on the old lap pages", () => {
  const ROUNDS = stepAt(UMRAH_STAGE.TAWAF, "tawaf-rounds");
  const LAPS = stepAt(UMRAH_STAGE.SAI, "sai-laps");

  // Round N's page opened from "Start round N", pressed as round N - 1 ended.
  it("lands on round 4's page with 3 rounds counted", () => {
    expect(counted(fromLapPages(v1(UMRAH_STAGE.TAWAF, 5)))).toEqual({
      step: ROUNDS,
      tawaf: 3,
      sai: 0,
    });
  });

  it.each([
    [2, 0],
    [8, 6],
  ])("maps Tawaf page %i to %i rounds counted", (page, rounds) => {
    expect(counted(fromLapPages(v1(UMRAH_STAGE.TAWAF, page)))).toEqual({
      step: ROUNDS,
      tawaf: rounds,
      sai: 0,
    });
  });

  it("keeps the steps before the rounds where they were", () => {
    expect(counted(fromLapPages(v1(UMRAH_STAGE.TAWAF, 1)))).toEqual({ step: 1, tawaf: 0, sai: 0 });
  });

  it("puts the Tawaf checklist after seven counted rounds", () => {
    expect(counted(fromLapPages(v1(UMRAH_STAGE.TAWAF, 9)))).toEqual({
      step: stepAt(UMRAH_STAGE.TAWAF, "tawaf-checklist"),
      tawaf: 7,
      sai: 0,
    });
  });

  it.each([
    [1, 0],
    [4, 3],
    [7, 6],
  ])("maps Sa'i page %i to %i laps counted, Tawaf's seven kept", (page, laps) => {
    expect(counted(fromLapPages(v1(UMRAH_STAGE.SAI, page)))).toEqual({
      step: LAPS,
      tawaf: 7,
      sai: laps,
    });
  });

  it("puts the end of Sa'i after seven counted laps", () => {
    expect(counted(fromLapPages(v1(UMRAH_STAGE.SAI, 8)))).toEqual({
      step: stepAt(UMRAH_STAGE.SAI, "sai-complete"),
      tawaf: 7,
      sai: 7,
    });
  });

  it("dates the carried laps of the rite under way at the last step taken", () => {
    const progress = fromLapPages(v1(UMRAH_STAGE.TAWAF, 5));
    expect(progress.laps.tawaf).toEqual([UPDATED, UPDATED, UPDATED]);
  });

  // A rite already left ended at its last exit, not at a later step.
  it("dates a passed rite's laps at that rite's last exit", () => {
    const tawafLeft = "2026-11-24T17:55:00.000Z";
    const progress = fromLapPages({
      ...v1(UMRAH_STAGE.SAI, 4),
      visits: [
        {
          rite: UMRAH_STAGE.TAWAF,
          enteredAt: "2026-11-24T16:00:00.000Z",
          leftAt: "2026-11-24T16:30:00.000Z",
        },
        { rite: UMRAH_STAGE.TAWAF, enteredAt: "2026-11-24T17:00:00.000Z", leftAt: tawafLeft },
      ],
    });
    expect(progress.laps.tawaf).toEqual(Array.from({ length: 7 }, () => tawafLeft));
    expect(progress.laps.sai).toEqual([UPDATED, UPDATED, UPDATED]);
  });

  it("dates a passed rite with no visit kept at the last step taken", () => {
    const progress = fromLapPages(v1(UMRAH_STAGE.SAI, 4));
    expect(progress.laps.tawaf).toEqual(Array.from({ length: 7 }, () => UPDATED));
  });

  it.each([UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAHALLUL])("leaves %s's steps as they were", (stage) => {
    const progress = fromLapPages(v1(stage, 2));
    expect(progress.currentStepIndex).toBe(2);
  });

  it("keeps a Tahallul under way past seven rounds and seven laps", () => {
    const progress = fromLapPages(v1(UMRAH_STAGE.TAHALLUL, 0));
    expect(counted(progress)).toEqual({ step: 0, tawaf: 7, sai: 7 });
  });

  it("starts Ihram with nothing counted", () => {
    expect(counted(fromLapPages(v1(UMRAH_STAGE.IHRAM, 3)))).toEqual({ step: 3, tawaf: 0, sai: 0 });
  });

  it("keeps every other field", () => {
    const old = v1(UMRAH_STAGE.TAWAF, 5);
    const { laps: _laps, currentStepIndex: _step, ...rest } = fromLapPages(old);
    const { currentStepIndex: _oldStep, ...oldRest } = old;
    expect(rest).toEqual(oldRest);
  });
});

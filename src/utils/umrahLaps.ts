import { UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import {
  SAI_DIRECTION,
  UMRAH_COUNTED_RITE,
  type CountedRite,
  type SaiDirection,
} from "@/enums/umrah";
import type { ActiveProgress, LapCounts } from "@/types/umrah";

/** A rite with no lap counted yet. */
export const noLaps = (): LapCounts => ({
  [UMRAH_COUNTED_RITE.TAWAF]: [],
  [UMRAH_COUNTED_RITE.SAI]: [],
});

export const lapsCounted = (progress: ActiveProgress, rite: CountedRite): number =>
  progress.laps[rite].length;

/** The lap being walked after `counted` laps; none once all are counted. */
export const lapUnderWay = (counted: number): number | null =>
  counted < UMRAH_LAPS ? counted + 1 : null;

/** The rite the current step counts laps of, if it counts any. */
export const countingRiteOf = (progress: ActiveProgress): CountedRite | undefined =>
  UMRAH_STAGES[progress.currentStageIndex]?.steps[progress.currentStepIndex]?.counts;

/** The lap a counting step stands on; null off one, or once all are counted. */
export const lapStepOf = (progress: ActiveProgress) => {
  const rite = countingRiteOf(progress);
  const lap = rite ? lapUnderWay(lapsCounted(progress, rite)) : null;
  return rite && lap !== null ? { rite, lap } : null;
};

/** Odd laps run from Safa to Marwa, even laps back. */
export const saiDirectionOf = (lap: number): SaiDirection =>
  lap % 2 === 1 ? SAI_DIRECTION.SAFA_TO_MARWA : SAI_DIRECTION.MARWA_TO_SAFA;

/** Progress as version 1 stored it: one page per lap, nothing counted. */
export type ProgressV1 = Omit<ActiveProgress, "laps">;

/** Where version 1's lap pages began: Tawaf's at step 2, Sa'i's at step 1. */
const FIRST_LAP_PAGE: Record<CountedRite, number> = {
  [UMRAH_COUNTED_RITE.TAWAF]: 2,
  [UMRAH_COUNTED_RITE.SAI]: 1,
};

const stageIndexOf = (rite: CountedRite) => UMRAH_STAGES.findIndex((stage) => stage.id === rite);
const countStepOf = (rite: CountedRite) =>
  UMRAH_STAGES[stageIndexOf(rite)].steps.findIndex((step) => step.counts === rite);

/** When a rite was last left, or null when no visit of it was kept. */
const lastExitOf = (old: ProgressV1, rite: CountedRite) =>
  old.visits.filter((visit) => visit.rite === rite).at(-1)?.leftAt ?? null;

// Lap N's page opened as lap N - 1 ended: it carries N - 1 laps. A rite
// already left is dated at its last exit; else at the last step taken.
export const fromLapPages = (old: ProgressV1): ActiveProgress => {
  const laps = noLaps();
  let step = old.currentStepIndex;
  for (const rite of Object.values(UMRAH_COUNTED_RITE)) {
    const stage = stageIndexOf(rite);
    if (old.currentStageIndex < stage) continue;
    const first = FIRST_LAP_PAGE[rite];
    const lastPage = first + UMRAH_LAPS - 1;
    const passed = old.currentStageIndex > stage;
    const counted = passed || step > lastPage ? UMRAH_LAPS : Math.max(0, step - first);
    const at = (passed ? lastExitOf(old, rite) : null) ?? old.updatedAt;
    laps[rite] = Array.from({ length: counted }, () => at);
    if (passed || step < first) continue;
    step = step > lastPage ? step - UMRAH_LAPS + 1 : countStepOf(rite);
  }
  return { ...old, currentStepIndex: step, laps };
};

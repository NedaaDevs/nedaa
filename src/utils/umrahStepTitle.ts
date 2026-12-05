import type { TFunction } from "i18next";

import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import type { ActiveProgress } from "@/types/umrah";
import { countingRiteOf, lapStepOf } from "@/utils/umrahLaps";
import { finishedRiteOf } from "@/utils/umrahResume";

/**
 * The step the person is on, by name; a lap step names its lap, written by
 * `digits`. Once a count step is full, the step after it is where they go on.
 */
export const umrahStepTitle = (
  progress: ActiveProgress,
  t: TFunction,
  digits: (text: string) => string
) => {
  // A rite just finished: the way on is the next rite's first step.
  const nextRite = finishedRiteOf(progress)?.next;
  if (nextRite) return nextRite.steps[0] ? t(nextRite.steps[0].titleKey) : null;
  const steps = UMRAH_STAGES[progress.currentStageIndex]?.steps ?? [];
  const lap = lapStepOf(progress);
  if (lap) {
    const step = steps[progress.currentStepIndex];
    return t(step.titleKey, { number: digits(String(lap.lap)) });
  }
  const full = countingRiteOf(progress) !== undefined;
  const step = steps[progress.currentStepIndex + (full ? 1 : 0)];
  return step ? t(step.titleKey) : null;
};

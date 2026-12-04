import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import type { StageId } from "@/enums/umrah";

/** The rite's place in the guide. */
export const stageAt = (id: StageId) => UMRAH_STAGES.findIndex((stage) => stage.id === id);

/** The step's place within its rite. */
export const stepAt = (stage: StageId, step: string) =>
  UMRAH_STAGES[stageAt(stage)].steps.findIndex((s) => s.id === step);

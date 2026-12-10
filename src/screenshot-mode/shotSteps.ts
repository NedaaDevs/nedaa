import { z } from "zod";

/** What a shot can ask the app to do once its screen is ready. */
export const SHOT_STEP = {
  WAIT: "wait",
  NEXT_PAGE: "next-page",
  PREVIOUS_PAGE: "previous-page",
  PLAY_AUDIO: "play-audio",
  PAUSE_AUDIO: "pause-audio",
  SCROLL_TO: "scroll-to",
  OPEN: "open",
  DISMISS: "dismiss",
  RUN_CLOCK: "run-clock",
} as const;

export type ShotStepKind = (typeof SHOT_STEP)[keyof typeof SHOT_STEP];

const bare = <K extends ShotStepKind>(kind: K) => z.object({ do: z.literal(kind) }).strict();
const aimed = <K extends ShotStepKind>(kind: K) =>
  z.object({ do: z.literal(kind), target: z.string().min(1) }).strict();

export const shotStepSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal(SHOT_STEP.WAIT), ms: z.number().int().positive() }).strict(),
  bare(SHOT_STEP.NEXT_PAGE),
  bare(SHOT_STEP.PREVIOUS_PAGE),
  bare(SHOT_STEP.PLAY_AUDIO),
  bare(SHOT_STEP.PAUSE_AUDIO),
  aimed(SHOT_STEP.SCROLL_TO),
  aimed(SHOT_STEP.OPEN),
  bare(SHOT_STEP.DISMISS),
  bare(SHOT_STEP.RUN_CLOCK),
]);

export type ShotStep = z.infer<typeof shotStepSchema>;

const stepsSchema = z.array(shotStepSchema);

/** The steps as the `steps` link parameter carries them. */
export const encodeShotSteps = (steps: readonly ShotStep[]): string => JSON.stringify(steps);

/** The link's steps, `[]` when it has none, or null when any is malformed. */
export const decodeShotSteps = (text: string | null): ShotStep[] | null => {
  if (text === null) return [];
  try {
    const result = stepsSchema.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
};

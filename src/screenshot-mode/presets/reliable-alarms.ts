import { RELIABLE_ALARMS_PRESET, type ReliableAlarmsPresetId } from "@/constants/Screenshot";
import { CHALLENGE_DIFFICULTY } from "expo-alarm";
import { z } from "zod";

import { CHALLENGE_COUNTS, WAKE_TASK_ID, WAKE_TASK_STEP_CHOICES } from "@/constants/WakeTask";

const stepsOf = <S extends number>(choices: readonly S[]) =>
  z.union(choices.map((steps) => z.literal(steps)));

// A Fajr alarm ringing at the screenshot day's Fajr, asking for one task.
export const reliableAlarmsSeedSchema = z.object({
  ringsAt: z.number(),
  timezone: z.string(),
  task: z.discriminatedUnion("id", [
    z.object({ id: z.literal(WAKE_TASK_ID.DHIKR), steps: stepsOf(WAKE_TASK_STEP_CHOICES) }),
    z.object({
      id: z.literal(WAKE_TASK_ID.MATH),
      steps: stepsOf(CHALLENGE_COUNTS),
      difficulty: z.enum(CHALLENGE_DIFFICULTY),
    }),
  ]),
  // Seeds the task board's draw, so each locale asks the same question.
  drawSeed: z.number().int().nonnegative().optional(),
});

export type ReliableAlarmsSeed = z.infer<typeof reliableAlarmsSeedSchema>;

const fajrRinging = {
  ringsAt: Date.parse("2026-05-13T04:23:00+03:00"),
  timezone: "Asia/Riyadh",
  task: { id: WAKE_TASK_ID.DHIKR, steps: 3 },
} as const;

const raw = {
  [RELIABLE_ALARMS_PRESET.FAJR_RINGING]: fajrRinging,
  [RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED]: { ...fajrRinging, drawSeed: 1 },
  [RELIABLE_ALARMS_PRESET.FAJR_RINGING_MATH]: {
    ...fajrRinging,
    task: { id: WAKE_TASK_ID.MATH, steps: 1, difficulty: CHALLENGE_DIFFICULTY.EASY },
    drawSeed: 1,
  },
} as const satisfies Record<ReliableAlarmsPresetId, unknown>;

export const reliableAlarmsPresets: Record<string, ReliableAlarmsSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, reliableAlarmsSeedSchema.parse(v)])
);

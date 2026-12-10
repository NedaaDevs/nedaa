import { RELIABLE_ALARMS_PRESET, type ReliableAlarmsPresetId } from "@/constants/Screenshot";
import { z } from "zod";

import { WAKE_TASK_ID, WAKE_TASK_STEP_CHOICES } from "@/constants/WakeTask";

// A Fajr alarm ringing at the screenshot day's Fajr, asking for one dhikr board.
export const reliableAlarmsSeedSchema = z.object({
  ringsAt: z.number(),
  timezone: z.string(),
  task: z.object({
    id: z.literal(WAKE_TASK_ID.DHIKR),
    steps: z.union(WAKE_TASK_STEP_CHOICES.map((steps) => z.literal(steps))),
  }),
  // Seeds the dhikr board's draw, so each locale asks the same question.
  dhikrSeed: z.number().int().nonnegative().optional(),
});

export type ReliableAlarmsSeed = z.infer<typeof reliableAlarmsSeedSchema>;

const fajrRinging = {
  ringsAt: Date.parse("2026-05-13T04:23:00+03:00"),
  timezone: "Asia/Riyadh",
  task: { id: WAKE_TASK_ID.DHIKR, steps: 3 },
} as const;

const raw = {
  [RELIABLE_ALARMS_PRESET.FAJR_RINGING]: fajrRinging,
  [RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED]: { ...fajrRinging, dhikrSeed: 1 },
} as const satisfies Record<ReliableAlarmsPresetId, unknown>;

export const reliableAlarmsPresets: Record<string, ReliableAlarmsSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, reliableAlarmsSeedSchema.parse(v)])
);

import { QADA_PRESET, type QadaPresetId } from "@/constants/Screenshot";
import { z } from "zod";

// Missed days per prayer; each non-zero count becomes one open batch.
const perPrayerSchema = z.object({
  fajr: z.number().int().nonnegative(),
  dhuhr: z.number().int().nonnegative(),
  asr: z.number().int().nonnegative(),
  maghrib: z.number().int().nonnegative(),
  isha: z.number().int().nonnegative(),
});

// Open batches, newest first, and the days already made up across them.
const batchesSchema = z.object({
  batches: z.array(z.number().int().positive()).min(1),
  completed: z.number().int().nonnegative(),
});

export const qadaSeedSchema = z.union([perPrayerSchema, batchesSchema]);

export type QadaSeed = z.infer<typeof qadaSeedSchema>;

const raw = {
  [QADA_PRESET.MISSED_3_2_4_1_2]: {
    fajr: 3,
    dhuhr: 2,
    asr: 4,
    maghrib: 1,
    isha: 2,
  },
  [QADA_PRESET.BATCHES_4_3_2_DONE_5]: { batches: [4, 3, 2], completed: 5 },
} as const satisfies Record<QadaPresetId, unknown>;

export const qadaPresets: Record<string, QadaSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, qadaSeedSchema.parse(v)])
);

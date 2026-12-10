import { HIJRI_CALENDAR_PRESET, type HijriCalendarPresetId } from "@/constants/Screenshot";
import { z } from "zod";

import { HIJRI_DATE_PARAM } from "@/constants/HijriConverter";

// A Hijri day the calendar opens on, picked; omitted, it opens on today.
export const hijriCalendarSeedSchema = z.object({
  date: z
    .object({
      year: z.number().int().positive(),
      month: z.number().int().min(1).max(12),
      day: z.number().int().min(1).max(30),
    })
    .optional(),
});

export type HijriCalendarSeed = z.infer<typeof hijriCalendarSeedSchema>;

const raw = {
  [HIJRI_CALENDAR_PRESET.DEFAULT]: {},
  [HIJRI_CALENDAR_PRESET.DHUL_HIJJAH_1447_ARAFAH]: { date: { year: 1447, month: 12, day: 9 } },
} as const satisfies Record<HijriCalendarPresetId, unknown>;

export const hijriCalendarPresets: Record<string, HijriCalendarSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, hijriCalendarSeedSchema.parse(v)])
);

/** The route params that open the seed's day, or undefined for today. */
export const hijriCalendarParams = ({ date }: HijriCalendarSeed) =>
  date && {
    [HIJRI_DATE_PARAM.YEAR]: String(date.year),
    [HIJRI_DATE_PARAM.MONTH]: String(date.month),
    [HIJRI_DATE_PARAM.DAY]: String(date.day),
  };

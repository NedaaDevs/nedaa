import {
  SCREENSHOT_PLACE,
  PRAYER_TIMES_PRESET,
  type PrayerTimesPresetId,
} from "@/constants/Screenshot";
import { z } from "zod";

export const prayerTimesSeedSchema = z.object({
  location: z.object({
    lat: z.number(),
    lng: z.number(),
    city: z.string(),
  }),
  nextPrayer: z.enum(["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"]),
  qadaCount: z.number().int().nonnegative(),
  // The city the shot is set in; omitted, Makkah.
  place: z.enum(SCREENSHOT_PLACE).optional(),
  // Shows Today's other times opened under the prayers.
  otherTimesOpen: z.boolean().optional(),
});

export type PrayerTimesSeed = z.infer<typeof prayerTimesSeedSchema>;

const istanbulDhuhr = {
  location: { lat: 41.01384, lng: 28.94966, city: "Istanbul" },
  nextPrayer: "Dhuhr",
  qadaCount: 0,
  place: SCREENSHOT_PLACE.ISTANBUL,
} as const;

const raw = {
  [PRAYER_TIMES_PRESET.MAKKAH_DHUHR_2H14M]: {
    location: { lat: 21.4225, lng: 39.8262, city: "Makkah" },
    nextPrayer: "Dhuhr",
    qadaCount: 0,
  },
  [PRAYER_TIMES_PRESET.ISTANBUL_DHUHR]: istanbulDhuhr,
  [PRAYER_TIMES_PRESET.ISTANBUL_DHUHR_OTHER_TIMES]: { ...istanbulDhuhr, otherTimesOpen: true },
} as const satisfies Record<PrayerTimesPresetId, unknown>;

export const prayerTimesPresets: Record<string, PrayerTimesSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, prayerTimesSeedSchema.parse(v)])
);

import { z } from "zod";

// Listen with the player bar up: a surah paused partway through.
export const quranListeningSeedSchema = z.object({
  surah: z.number().int().min(1).max(114),
  ayahCount: z.number().int().positive(),
  pausedAtSeconds: z.number().nonnegative(),
  totalSeconds: z.number().positive(),
});

export type QuranListeningSeed = z.infer<typeof quranListeningSeedSchema>;

const raw = {
  // Al-Kahf, 110 ayahs, paused at 12:40 of 51:30.
  "al-kahf-paused": { surah: 18, ayahCount: 110, pausedAtSeconds: 760, totalSeconds: 3090 },
} as const;

export const quranListeningPresets: Record<string, QuranListeningSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, quranListeningSeedSchema.parse(v)])
);

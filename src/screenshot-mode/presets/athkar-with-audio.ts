import { z } from "zod";

export const athkarWithAudioSeedSchema = z.object({
  reciter: z.string().optional(),
  trackIndex: z.number().int().nonnegative(),
  pausedAtSeconds: z.number().nonnegative(),
  totalSeconds: z.number().positive(),
  // Shows the control playing; the store says so and no audio starts.
  playing: z.boolean().optional(),
  // Counts made on the dhikr out of its total; the ones before it are done.
  counted: z.number().int().positive().optional(),
});

export type AthkarWithAudioSeed = z.infer<typeof athkarWithAudioSeedSchema>;

const raw = {
  "track-2-at-1m14s": {
    reciter: "Mishary Alafasy",
    trackIndex: 2,
    pausedAtSeconds: 74,
    totalSeconds: 240,
  },
  // The ninth morning dhikr, said three of its seven times, with the audio on.
  "morning-playing": {
    trackIndex: 8,
    pausedAtSeconds: 12,
    totalSeconds: 30,
    playing: true,
    counted: 3,
  },
} as const;

export const athkarWithAudioPresets: Record<string, AthkarWithAudioSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, athkarWithAudioSeedSchema.parse(v)])
);

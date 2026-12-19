import { z } from "zod";

import { ATHKAR_WITH_AUDIO_PRESET } from "@/constants/Screenshot";

export const athkarWithAudioSeedSchema = z.object({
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
  [ATHKAR_WITH_AUDIO_PRESET.TRACK_2_AT_1M14S]: {
    trackIndex: 2,
    pausedAtSeconds: 74,
    totalSeconds: 240,
  },
  // The same dhikr as below, before its audio starts.
  [ATHKAR_WITH_AUDIO_PRESET.MORNING_COUNTED]: {
    trackIndex: 8,
    pausedAtSeconds: 0,
    totalSeconds: 30,
    counted: 3,
  },
  // The ninth morning dhikr, said three of its seven times, with the audio on.
  [ATHKAR_WITH_AUDIO_PRESET.MORNING_PLAYING]: {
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

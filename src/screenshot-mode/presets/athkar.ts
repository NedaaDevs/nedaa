import { ATHKAR_PRESET, type AthkarPresetId } from "@/constants/Screenshot";
import { z } from "zod";

export const athkarSeedSchema = z.object({
  period: z.enum(["morning", "evening"]),
  progress: z.object({ completed: z.number().int(), total: z.number().int() }),
  // An `athkar.items` key the session opens on, placed after the done ones.
  first: z.string().min(1).optional(),
  // Counts already made on the dhikr the session opens on, out of its own total.
  counted: z.number().int().positive().optional(),
});

export type AthkarSeed = z.infer<typeof athkarSeedSchema>;

// A one-line dhikr, so the counter has room below the text.
export const SHORT_DHIKR = "subhanAllahWaBihamdihi";

const raw = {
  [ATHKAR_PRESET.MORNING_3_OF_10]: {
    period: "morning",
    progress: { completed: 3, total: 10 },
  },
  // Opens on the short dhikr.
  [ATHKAR_PRESET.MORNING_3_OF_10_SHORT_FIRST]: {
    period: "morning",
    progress: { completed: 3, total: 10 },
    first: SHORT_DHIKR,
  },
  // The same dhikr part way through its hundred.
  [ATHKAR_PRESET.MORNING_34_OF_100]: {
    period: "morning",
    progress: { completed: 3, total: 10 },
    first: SHORT_DHIKR,
    counted: 34,
  },
  // The same moment in the evening list, for a set shot before Maghrib.
  [ATHKAR_PRESET.EVENING_34_OF_100]: {
    period: "evening",
    progress: { completed: 3, total: 10 },
    first: SHORT_DHIKR,
    counted: 34,
  },
  // Every dhikr counted, so the session shows its finished state.
  [ATHKAR_PRESET.MORNING_FINISHED]: {
    period: "morning",
    progress: { completed: 10, total: 10 },
  },
  [ATHKAR_PRESET.EVENING_FINISHED]: {
    period: "evening",
    progress: { completed: 10, total: 10 },
  },
} as const satisfies Record<AthkarPresetId, unknown>;

export const athkarPresets: Record<string, AthkarSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, athkarSeedSchema.parse(v)])
);

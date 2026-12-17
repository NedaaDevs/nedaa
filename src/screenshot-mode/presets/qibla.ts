import { QIBLA_PRESET, SCREENSHOT_PLACE, type QiblaPresetId } from "@/constants/Screenshot";
import { z } from "zod";

export const qiblaSeedSchema = z.object({
  heading: z.number().min(0).max(360),
  qiblaBearing: z.number().min(0).max(360),
  city: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  // The city the shot is set in.
  place: z.enum(SCREENSHOT_PLACE),
});

export type QiblaSeed = z.infer<typeof qiblaSeedSchema>;

const raw = {
  // Madinah's row in cities-seed.db, with the heading on the Qibla bearing
  // (calculateQiblaDirection of it, 176.29): the dial shows the aligned state.
  [QIBLA_PRESET.MADINAH_ALIGNED_176]: {
    heading: 176,
    qiblaBearing: 176,
    city: "Madinah",
    lat: 24.46861,
    lng: 39.61417,
    place: SCREENSHOT_PLACE.MADINAH,
  },
} as const satisfies Record<QiblaPresetId, unknown>;

export const qiblaPresets: Record<string, QiblaSeed> = Object.fromEntries(
  Object.entries(raw).map(([k, v]) => [k, qiblaSeedSchema.parse(v)])
);

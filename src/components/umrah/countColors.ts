import type { ColorToken } from "@/constants/Palette";

// The primary fill inked in the sky colour; the hold sweeps `fg` over it.
export const UMRAH_COUNT_COLORS = {
  fill: "accent",
  ink: "bg",
  sweep: "fg",
} as const satisfies { fill: ColorToken; ink: ColorToken; sweep: ColorToken };

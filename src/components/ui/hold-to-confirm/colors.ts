import type { ColorToken } from "@/constants/Palette";

// A destructive fill inked in the sky colour; the hold sweeps `fg` over it,
// deepening the fill away from the label's ink.
export const HOLD_TO_CONFIRM_COLORS = {
  fill: "danger",
  ink: "bg",
  sweep: "fg",
} as const satisfies { fill: ColorToken; ink: ColorToken; sweep: ColorToken };

export const HOLD_SWEEP_OPACITY = 0.2;

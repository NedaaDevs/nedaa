import type { ColorToken } from "@/constants/Palette";

/** A text field's paint, on the sky and in a sheet, as palette keys. */
export const FIELD_PAINT = {
  FILL: "surface",
  /** The resting edge: 3:1 on the fill over every sky. */
  EDGE: "fieldBorder",
  FOCUS: "accent",
} as const satisfies Record<string, ColorToken>;

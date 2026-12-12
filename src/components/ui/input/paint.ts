import type { ColorToken } from "@/constants/Palette";

/** A text field's paint, as palette keys; the drift test holds it to `input.*`. */
export const FIELD_PAINT = {
  FILL: "surface",
  /** The resting edge: 3:1 on the fill over every sky. */
  EDGE: "fieldBorder",
  FOCUS: "accentText",
} as const satisfies Record<string, ColorToken>;

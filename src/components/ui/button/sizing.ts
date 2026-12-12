// Pure label sizing for Button, kept free of Tamagui imports for jest.
import { FONT_SIZE_STEPS, resolveFontSize } from "@/components/ui/text/sizing";

// Label size per Button variant, from the shared type scale.
export const BUTTON_FONT_SIZE: Record<string, number> = {
  xs: FONT_SIZE_STEPS[1],
  sm: FONT_SIZE_STEPS[2],
  md: FONT_SIZE_STEPS[4],
  lg: FONT_SIZE_STEPS[4],
  xl: FONT_SIZE_STEPS[5],
};

/** An explicit fontSize (number or `$` token) beats the variant; both scale. */
export const buttonLabelFontSize = (
  size: string | undefined,
  explicit: unknown,
  m: number
): number => {
  const base = resolveFontSize(explicit) ?? BUTTON_FONT_SIZE[size ?? "md"] ?? BUTTON_FONT_SIZE.md;
  return base * m;
};

/** A `#RRGGBB` colour at an alpha, as `#RRGGBBAA`; an alpha it has is replaced. */
export const hexAlpha = (hex: string, alpha: number): string =>
  `${hex.slice(0, 7)}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase()}`;

const SIX_DIGIT_HEX = /^#[0-9A-Fa-f]{6}$/;

/** A `#RRGGBB` colour at no alpha; transparent for any other form. */
export const clearOf = (hex: string): string =>
  SIX_DIGIT_HEX.test(hex) ? `${hex}00` : "transparent";

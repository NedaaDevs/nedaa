/** WCAG relative luminance of an opaque `#RRGGBB`. */
export const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio of two opaque `#RRGGBB` colours. */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The first of `inks` that reads at `ratio` on `ground`, or the strongest when none does. */
export const readableInk = <T extends string>(
  ground: string,
  inks: readonly [T, ...T[]],
  ratio: number
): T =>
  inks.find((ink) => contrast(ink, ground) >= ratio) ??
  inks.reduce((best, ink) => (contrast(ink, ground) > contrast(best, ground) ? ink : best));

const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);

const toHex = (channels: number[]) =>
  `#${channels.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** `top` (`#RRGGBB` or `#RRGGBBAA`) laid over an opaque `ground`, flattened to `#RRGGBB`. */
export const over = (top: string, ground: string) => {
  const alpha = top.length === 9 ? channel(top, 7) / 255 : 1;
  return toHex([1, 3, 5].map((i) => channel(top, i) * alpha + channel(ground, i) * (1 - alpha)));
};

/** The colour `t` of the way from `a` to `b`, both `#RRGGBB`. */
export const mix = (a: string, b: string, t: number) =>
  toHex([1, 3, 5].map((i) => channel(a, i) * (1 - t) + channel(b, i) * t));

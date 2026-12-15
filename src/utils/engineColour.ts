// A colour the engine can read. Its iOS and Android bridges take hex only and
// read a short hex each its own way, so every colour leaves as #rrggbbaa:
// rgb()/rgba() with decimal channels or a percent alpha, and 3, 4, 6 or 8
// digit hex. An unread value is left as it is, for the engine's default.
const RGB = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)(%?)\s*)?\)$/i;
const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

const hexByte = (n: number) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");

const fullHex = (hex: string) => {
  const digits = hex.slice(1).toLowerCase();
  const long = digits.length > 4 ? digits : [...digits].map((d) => d + d).join("");
  return `#${long.length === 6 ? `${long}ff` : long}`;
};

export const toEngineColour = (css: string): string => {
  const value = css.trim();
  if (HEX.test(value)) return fullHex(value);
  const m = RGB.exec(value);
  if (!m) return css;
  const [, r, g, b, a, percent] = m;
  const alpha = a === undefined ? 1 : Number(a) / (percent ? 100 : 1);
  return `#${hexByte(+r)}${hexByte(+g)}${hexByte(+b)}${hexByte(alpha * 255)}`;
};

import { formatNumberToLocale } from "@/utils/number";

/** Seconds as "m:ss", or "h:mm:ss" past an hour, in the app's numerals. */
export const formatPlaybackTime = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const loc = (n: number, pad = false) =>
    formatNumberToLocale(pad ? String(n).padStart(2, "0") : String(n));
  return h > 0 ? `${loc(h)}:${loc(m, true)}:${loc(r, true)}` : `${loc(m)}:${loc(r, true)}`;
};

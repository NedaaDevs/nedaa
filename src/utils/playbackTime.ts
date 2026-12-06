import type { TFunction } from "i18next";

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

/** A position as words, minutes and seconds, so no reader reads it as a clock. */
export const spokenPlaybackTime = (seconds: number, t: TFunction): string => {
  const s = Math.max(0, Math.floor(seconds));
  const [minute, second] = [Math.floor(s / 60), s % 60];
  const minutes = t("a11y.quran.listen.at.minutes", { count: minute });
  const secondsPart = t("a11y.quran.listen.at.seconds", { count: second });
  if (minute === 0) return secondsPart;
  if (second === 0) return minutes;
  return t("a11y.quran.listen.at.both", { minutes, seconds: secondsPart });
};

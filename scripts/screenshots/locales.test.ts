import { describe, expect, test } from "bun:test";
import { AppLocale } from "@/enums/app";
import { isRTLLocale } from "@/utils/locale";
import { CAPTION_LOCALES, LOCALES, splitByCaptions, textDirection } from "./locales.ts";

describe("locales", () => {
  test("captures every locale the app ships", () => {
    expect([...LOCALES].sort()).toEqual(Object.values(AppLocale).sort());
  });

  test("lays each locale out in the direction the app gives it", () => {
    for (const locale of LOCALES) {
      expect(textDirection(locale)).toBe(isRTLLocale(locale) ? "rtl" : "ltr");
    }
  });

  test("composes only the locales that have caption copy, and returns the rest", () => {
    const { captioned, uncaptioned } = splitByCaptions(LOCALES);
    expect(captioned).toEqual(CAPTION_LOCALES.filter((l) => LOCALES.includes(l)));
    expect([...captioned, ...uncaptioned].sort()).toEqual([...LOCALES].sort());
  });
});

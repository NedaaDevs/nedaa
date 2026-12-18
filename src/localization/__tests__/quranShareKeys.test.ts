import en from "@/localization/locales/en.json";
import ar from "@/localization/locales/ar.json";

// The switch displays and announces the same label.
const SHIPPED = {
  en: "Include logo",
  ar: "إضافة الشعار",
} as const;

it("keeps the English share tagline", () => {
  expect(en["quran.share.tagline"]).toBe("Shared with Nedaa");
});

describe.each([
  ["en", en, SHIPPED.en],
  ["ar", ar, SHIPPED.ar],
] as const)("Quran share keys in %s", (_, bundle, shipped) => {
  it("keeps the shipped switch label", () => {
    expect(bundle["quran.share.includeLogo"]).toBe(shipped);
  });

  it("names the switch for screen readers with the same words", () => {
    expect(bundle["a11y.share.includeLogo"]).toBe(shipped);
  });
});

import en from "@/localization/locales/en.json";
import ar from "@/localization/locales/ar.json";

// The switch displays and announces the same label.
const SHIPPED = {
  en: "Show Nedaa logo",
  ar: "إظهار شعار نِداء",
} as const;

it("uses the app name beside the logo in English and Arabic", () => {
  expect(en["quran.share.tagline"]).toBe(en["brand.name"]);
  expect(ar["quran.share.tagline"]).toBe(ar["brand.name"]);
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

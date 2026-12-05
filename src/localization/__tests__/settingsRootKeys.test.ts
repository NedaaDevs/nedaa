import { AppLocale } from "@/enums/app";
import ar from "@/localization/locales/ar.json";
import en from "@/localization/locales/en.json";
import { CROWDIN_LOCALES, HAND_WRITTEN_LOCALES, LOCALE_BUNDLES } from "@/test-helpers/locales";

const PREFIXES = [
  "settings.sections.",
  "settings.rows.",
  "settings.summary.",
  "a11y.settings.rate",
  "a11y.settings.share",
];

const ARABIC_FORMS = ["zero", "one", "two", "few", "many", "other"];
/** An offset of zero reads "No adjustment", so its phrases skip that form. */
const NONZERO_FORMS = ARABIC_FORMS.filter((form) => form !== "zero");

/** The count phrases the root reads, each with the Arabic forms it can take. */
const COUNTED: Record<string, readonly string[]> = {
  "settings.summary.alerts": ARABIC_FORMS,
  "settings.hijri.date.adjustments.plusDays": NONZERO_FORMS,
  "settings.hijri.date.adjustments.minusDays": NONZERO_FORMS,
};

/** Strings on the root that name the app. */
const NAMING = ["settings.rateApp", "settings.shareApp", "settings.shareMessage"];

/** Plural forms are checked per count phrase below; locales differ. */
const PLURAL_FORM = /_(zero|one|two|few|many|other)$/;

const keys = Object.keys(en).filter(
  (key) => PREFIXES.some((prefix) => key.startsWith(prefix)) && !PLURAL_FORM.test(key)
);

const defined = (bundle: Record<string, unknown>, key: string) =>
  expect(bundle[key]).toEqual(expect.stringMatching(/\S/));

// A missing key falls back to English, so the screen hides the gap.
describe.each(HAND_WRITTEN_LOCALES)("Settings root in %s", (locale) => {
  const bundle = LOCALE_BUNDLES[locale];

  it("finds the keys", () => {
    expect(keys.length).toBeGreaterThan(10);
  });

  it.each([...keys, ...NAMING])("defines %s", (key) => {
    defined(bundle, key);
  });

  it.each(Object.keys(COUNTED))("defines %s for a count", (base) => {
    defined(bundle, `${base}_other`);
  });
});

// Crowdin may not have a new key yet; a key it has holds text.
describe.each(CROWDIN_LOCALES)("Settings root in %s", (locale) => {
  const bundle = LOCALE_BUNDLES[locale];
  const carried = [...keys, ...NAMING].filter((key) => bundle[key] !== undefined);

  it.each(carried)("defines %s", (key) => {
    defined(bundle, key);
  });
});

describe.each(Object.values(AppLocale))("Settings root names in %s", (locale) => {
  const bundle = LOCALE_BUNDLES[locale];

  it("names the app only through brand.name", () => {
    // A link's host is an address, not the name on screen.
    const named = [...keys, ...NAMING]
      .filter((key) => bundle[key] !== undefined)
      .map((key) => String(bundle[key]).replace(/https?:\/\/\S+/g, ""));

    expect(named.filter((text) => /nedaa|ن[ِ]?داء/i.test(text))).toEqual([]);
  });
});

// Arabic inflects a count six ways; a missing form reads as "other".
describe.each(Object.entries(COUNTED))("%s in Arabic", (base, forms) => {
  it.each(forms)("states the %s form", (form) => {
    expect(ar[`${base}_${form}` as keyof typeof ar]).toEqual(expect.stringMatching(/\S/));
  });
});

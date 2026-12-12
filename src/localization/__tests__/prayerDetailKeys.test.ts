import { AppLocale } from "@/enums/app";
import en from "@/localization/locales/en.json";
import { CROWDIN_LOCALES, LOCALE_BUNDLES } from "@/test-helpers/locales";

// English marks a count sentence with _one/_other; the stem is the key the code asks for.
const PLURAL = /_(one|other)$/;
const sheetKeys = Object.keys(en).filter(
  (key) => key.startsWith("prayerDetail.") || key.startsWith("a11y.prayerDetail.")
);

// Keys Crowdin has not translated yet; Malay and Urdu fall back to English for them.
const NOT_YET_IN_CROWDIN: readonly string[] = [
  "prayerDetail.sections.allPrayers",
  "a11y.prayerDetail.alertsHeader.applyAllHint",
  "prayerDetail.alertsHeader.applyAll",
  "prayerDetail.applyAll.title",
  "prayerDetail.applyAll.bodyNone",
  "prayerDetail.applyAll.body_one",
  "prayerDetail.applyAll.body_other",
  "prayerDetail.applyAll.confirm",
  "prayerDetail.applyAll.done",
  "prayerDetail.playback.athanOn",
  "prayerDetail.playback.iqamaOn",
  "prayerDetail.alertsNotSet",
];

const isCrowdin = (locale: AppLocale) => CROWDIN_LOCALES.some((crowdin) => crowdin === locale);

const keysFor = (locale: AppLocale) =>
  isCrowdin(locale) ? sheetKeys.filter((key) => !NOT_YET_IN_CROWDIN.includes(key)) : sheetKeys;

// A locale falls back to English for a missing key, so nothing on screen shows the gap.
describe.each(Object.values(AppLocale))("the prayer sheet in %s", (locale) => {
  const bundle = LOCALE_BUNDLES[locale];
  const keys = keysFor(locale);
  const plain = keys.filter((key) => !PLURAL.test(key));
  const counted = [
    ...new Set(keys.filter((key) => PLURAL.test(key)).map((key) => key.replace(PLURAL, ""))),
  ];

  it.each(plain)("defines %s", (key) => {
    expect(bundle[key]).toEqual(expect.stringMatching(/\S/));
  });

  // Every form the language's plural rule can pick, not only English's two.
  it.each(counted)("inflects %s for every count", (stem) => {
    const forms = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    for (const form of forms) {
      expect([form, bundle[`${stem}_${form}`]]).toEqual([form, expect.stringMatching(/\S/)]);
    }
  });
});

describe("keys waiting for Crowdin", () => {
  // An exemption outlives its reason once the key ships or is removed.
  it.each(NOT_YET_IN_CROWDIN)("%s is still a sheet key in English", (key) => {
    expect(sheetKeys).toContain(key);
  });
});

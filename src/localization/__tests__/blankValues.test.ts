import { AppLocale } from "@/enums/app";
import i18n, { I18N_NAMESPACE } from "@/localization/i18n";
import { translatedOnly, type LocaleValue } from "@/localization/i18n/translatedOnly";
import { CROWDIN_LOCALES } from "@/test-helpers/locales";

const blanksIn = (value: LocaleValue): number => {
  if (typeof value === "string") return value === "" ? 1 : 0;
  const members = Array.isArray(value) ? value : Object.values(value);
  return members.reduce((sum, member) => sum + blanksIn(member), 0);
};

describe("translatedOnly", () => {
  it("drops a blank text and keeps a translated one", () => {
    expect(translatedOnly({ empty: "", full: "teks" })).toEqual({ full: "teks" });
  });

  it("drops a list that holds a blank item", () => {
    expect(translatedOnly({ days: ["Ahad", ""], months: ["Rejab"] })).toEqual({
      months: ["Rejab"],
    });
  });

  it("keeps a group's translated members", () => {
    expect(translatedOnly({ group: { empty: "", full: "teks" } })).toEqual({
      group: { full: "teks" },
    });
  });
});

describe("a Crowdin locale as loaded", () => {
  it.each(CROWDIN_LOCALES)("holds no blank text in %s", (locale) => {
    expect(blanksIn(i18n.getResourceBundle(locale, I18N_NAMESPACE))).toBe(0);
  });

  it.each(CROWDIN_LOCALES)("leaves an untranslated key to English in %s", (locale) => {
    const key = "blankValues.probe";
    i18n.addResource(AppLocale.EN, I18N_NAMESPACE, key, "English text");
    i18n.addResourceBundle(locale, I18N_NAMESPACE, translatedOnly({ [key]: "" }), true, false);

    expect(i18n.exists(key, { lng: locale, fallbackLng: [] })).toBe(false);
    expect(i18n.exists(key, { lng: locale })).toBe(true);
  });
});

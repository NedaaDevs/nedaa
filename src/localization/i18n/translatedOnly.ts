/** A locale file's value: a text, a list of texts, or a group of them. */
export type LocaleValue = string | readonly LocaleValue[] | LocaleGroup;

export type LocaleGroup = { readonly [key: string]: LocaleValue };

const isList = (value: LocaleValue): value is readonly LocaleValue[] => Array.isArray(value);

const isGroup = (value: LocaleValue): value is LocaleGroup =>
  typeof value === "object" && !isList(value);

// A list is read whole, so one blank item leaves the list to the fallback locale.
const isBlank = (value: LocaleValue): boolean =>
  value === "" || (isList(value) && value.some(isBlank));

/** Crowdin writes an untranslated text as ""; without the key, i18next reads the fallback locale. */
export const translatedOnly = (bundle: LocaleGroup): LocaleGroup =>
  Object.fromEntries(
    Object.entries(bundle)
      .filter(([, value]) => !isBlank(value))
      .map(([key, value]) => [key, isGroup(value) ? translatedOnly(value) : value])
  );

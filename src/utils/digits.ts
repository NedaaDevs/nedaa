const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export const toWesternDigits = (str: string) =>
  str.replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit)));

export const toArabicIndicDigits = (str: string) =>
  str.replace(/[0-9]/g, (digit) => ARABIC_INDIC_DIGITS[Number(digit)]);

// Western digits are the stored form everywhere, so Arabic is the only
// locale that converts, and only when the reader keeps Arabic numerals.
const keepsArabicDigits = (locale: string, useWesternNumerals: boolean) =>
  locale.startsWith("ar") && !useWesternNumerals;

// Arabic-Indic digits already in the text are deliberate and pass through.
export const localizeDigits = (str: string, locale: string, useWesternNumerals: boolean) =>
  keepsArabicDigits(locale, useWesternNumerals) ? toArabicIndicDigits(str) : str;

// Each place followed by a whole number of three-digit groups.
const THOUSANDS = /\B(?=(\d{3})+(?!\d))/g;

/** A whole count: comma-grouped Western digits, or ungrouped Arabic-Indic. */
export const countText = (count: number, locale: string, useWesternNumerals: boolean) =>
  keepsArabicDigits(locale, useWesternNumerals)
    ? toArabicIndicDigits(String(count))
    : String(count).replace(THOUSANDS, ",");

/** The Unicode left-to-right isolate and the mark that closes it. */
export const LTR_ISOLATE = { OPEN: "\u2066", CLOSE: "\u2069" } as const;

/** The Unicode first-strong isolate: it takes the direction of its text. */
export const FIRST_STRONG_ISOLATE = { OPEN: "\u2068", CLOSE: "\u2069" } as const;

/** Holds a name apart in a sentence, in whichever script it is written. */
export const isolateName = (name: string) =>
  `${FIRST_STRONG_ISOLATE.OPEN}${name}${FIRST_STRONG_ISOLATE.CLOSE}`;

// A Latin number with its sign, and any time, decimal or range joined to it.
const LATIN_NUMBER = /[+\-\u2212]?[0-9]+(?:[:.,\u2013\-\u2212][0-9]+)*/g;

/** Holds each Latin number left to right, so RTL text cannot reorder it. */
export const isolateLatinNumbers = (str: string) =>
  str.replace(LATIN_NUMBER, (number) => `${LTR_ISOLATE.OPEN}${number}${LTR_ISOLATE.CLOSE}`);

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;
/** Arabic decimal separator, produced by Arabic and Urdu keyboards. */
const ARABIC_DECIMAL_SEPARATOR = "٫";

/**
 * Rewrites Arabic-Indic and extended Arabic-Indic digits — and the Arabic decimal
 * separator — as their ASCII equivalents, so a coordinate typed on an Arabic or Urdu
 * keyboard parses the same as one typed on a Latin keyboard.
 */
export const toAsciiNumerals = (text: string): string =>
  [...text]
    .map((character) => {
      if (character === ARABIC_DECIMAL_SEPARATOR) return ".";

      const code = character.charCodeAt(0);
      if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
        return String(code - ARABIC_INDIC_ZERO);
      }
      if (code >= EXTENDED_ARABIC_INDIC_ZERO && code <= EXTENDED_ARABIC_INDIC_ZERO + 9) {
        return String(code - EXTENDED_ARABIC_INDIC_ZERO);
      }
      return character;
    })
    .join("");

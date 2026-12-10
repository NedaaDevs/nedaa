// Utils
import { timestampToDateInt } from "@/utils/date";

// List of locales that support athkar feature
export const ATHKAR_SUPPORTED_LOCALES = ["ar", "en", "ur"];

/**
 * Check if the current locale supports athkar feature
 * @param locale
 * @returns boolean indicating if athkar is supported
 */
export const isAthkarSupported = (locale: string): boolean => {
  // Extract the base language code (e.g., 'ar' from 'ar-SA')
  const baseLocale = locale.split("-")[0];
  return ATHKAR_SUPPORTED_LOCALES.includes(baseLocale);
};

/**
 * Get today's date as an integer (YYYYMMDD format)
 * @param timezone
 *
 * @returns date integer (20250731)
 */
export const getTodayInt = (timezone: string): number => {
  return timestampToDateInt(Date.now() / 1000, timezone);
};

/**
 * Convert date integer to ISO date string
 * @param dateInt (20250731)
 *
 * @returns string (2025-07-31)
 */
export const dateIntToString = (dateInt: number): string => {
  const dateStr = dateInt.toString();
  return `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
};

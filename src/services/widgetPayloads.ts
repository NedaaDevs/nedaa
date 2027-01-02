import type { TFunction } from "i18next";
import { Platform } from "react-native";

import { RAMADAN_MONTH } from "@/constants/Hijri";
import { PlatformType } from "@/enums/app";
import { HijriNative, dateToInt, timeZonedNow } from "@/utils/date";
import { upcomingImportantDays } from "@/utils/importantDays";
import { sharedDb } from "@/services/db";
import { syncAthkarSpans } from "@/services/widgetAthkarPeriods";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { formatNumberToLocale } from "@/utils/number";
import { refreshAllWidgets } from "expo-widgets";
import { reloadAllWidgets } from "expo-widget";
import { AppLogger } from "@/utils/appLogger";
import { PlacesDB } from "@/services/places-db";
import { widgetCity } from "@/services/widgetCity";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import { resolveLocalizedName } from "@/utils/cities";
import { errorText } from "@/utils/errorText";

const log = AppLogger.create("widgets");

export type WidgetImportantDay = {
  id: string;
  name: string;
  hijriLabel: string;
  dateISO: string;
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Numerals go through formatNumberToLocale so Arabic renders Eastern-Arabic
// digits (honoring the Western-numerals preference), same as in-app text.
const hijriLabelOf = (t: TFunction, day: number, month: number, year: number) =>
  `${formatNumberToLocale(String(day))} ${t(`hijriMonths.${month - 1}`)} ${formatNumberToLocale(String(year))}`;

// Pure builders (tested); the writer below persists them for the Kotlin side.
export const buildImportantDaysPayload = (
  t: TFunction,
  timezone: string,
  hijriDaysOffset: number
): WidgetImportantDay[] =>
  upcomingImportantDays({ timezone, hijriDaysOffset }).map((d) => ({
    id: d.id,
    name: t(d.i18nKey),
    hijriLabel: hijriLabelOf(t, d.hijriDay, d.hijriMonth, d.hijriYear),
    dateISO: iso(d.expectedGregorian),
  }));

export type HijriDateParts = { day: number; month: number; year: number };

// The parts let a widget in another language name the same day.
export const buildHijriTodayPayload = (
  t: TFunction,
  timezone: string,
  hijriDaysOffset: number
): { hijriLabel: string; hijriDate: HijriDateParts } => {
  const raw = HijriNative.today(timezone);
  const today = hijriDaysOffset !== 0 ? HijriNative.addDays(raw, hijriDaysOffset) : raw;
  return {
    hijriLabel: hijriLabelOf(t, today.day, today.month, today.year),
    hijriDate: { day: today.day, month: today.month, year: today.year },
  };
};

export type WidgetRamadan = { ramadanStartISO: string; ramadanLength: number };

// The current Ramadan, or the next one outside it, in the user's Hijri calendar: the
// same offset and Umm al-Qura math as Important Days, so the iOS widget's Ramadan days
// match the app's.
export const buildRamadanPayload = (args: {
  timezone: string;
  hijriDaysOffset: number;
}): WidgetRamadan => {
  const { timezone, hijriDaysOffset } = args;
  const raw = HijriNative.today(timezone);
  const today = hijriDaysOffset !== 0 ? HijriNative.addDays(raw, hijriDaysOffset) : raw;
  const year = today.month <= RAMADAN_MONTH ? today.year : today.year + 1;
  const g = HijriNative.toGregorian(year, RAMADAN_MONTH, 1);
  // +1 offset ⇒ the user's 1 Ramadan is one Gregorian day earlier (see nextHijriOccurrence).
  return {
    ramadanStartISO: iso(new Date(g.year, g.month - 1, g.day - hijriDaysOffset)),
    ramadanLength: HijriNative.getDaysInMonth(RAMADAN_MONTH, year),
  };
};

/** Hands the saved places to the widgets, named in the app's language. */
const syncSavedPlaces = async (): Promise<void> => {
  // An unread store would empty the widgets' list.
  if (!useSavedPlacesStore.persist.hasHydrated()) return;
  const places = useSavedPlacesStore.getState().places.map(({ id, city }) => ({
    id,
    name: resolveLocalizedName(city.name, city.names, i18n.language),
    timezone: city.timezone,
  }));
  try {
    await PlacesDB.writeWidgetPlaces(places);
  } catch (e) {
    // The user's own times still reach the widgets.
    log.w("Sync", `saved places write failed: ${errorText(e)}`);
  }
};

// Writes Important Days, the Hijri date, the config and, on iOS, the athkar
// spans over the shared connection (a second one NPEs); failures stay inside.
export const syncWidgetPayloads = async (): Promise<void> => {
  // Android reads these tables from nedaa.db directly; iOS reads the same DB
  // via the App Group container (see getDirectory in services/db).
  if (Platform.OS !== PlatformType.ANDROID && Platform.OS !== PlatformType.IOS) return;
  try {
    const t = i18n.t.bind(i18n);
    const { hijriDaysOffset } = useAppStore.getState();
    const timezone = useLocationStore.getState().locationDetails.timezone;
    const days = buildImportantDaysPayload(t, timezone, hijriDaysOffset);
    const h = buildHijriTodayPayload(t, timezone, hijriDaysOffset);
    const ramadan = buildRamadanPayload({ timezone, hijriDaysOffset });
    const useWesternNumerals = usePreferencesStore.getState().useWesternNumerals ? 1 : 0;
    const city = widgetCity(t);

    await sharedDb.run(async (db) => {
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS widget_important_days
           (id TEXT PRIMARY KEY, name TEXT, hijriLabel TEXT, dateISO TEXT, sort INTEGER);
         CREATE TABLE IF NOT EXISTS widget_hijri_today (id INTEGER PRIMARY KEY CHECK (id = 1), hijriLabel TEXT, dateInt INTEGER);
         CREATE TABLE IF NOT EXISTS widget_config (id INTEGER PRIMARY KEY CHECK (id = 1), locale TEXT, useWesternNumerals INTEGER, timezone TEXT, hijriDaysOffset INTEGER);`
      );
      // Columns added after the tables shipped. ALTER throws when the column is already
      // there, which is the normal case, so each one is attempted independently.
      for (const alter of [
        `ALTER TABLE widget_hijri_today ADD COLUMN dateInt INTEGER`,
        `ALTER TABLE widget_config ADD COLUMN timezone TEXT`,
        `ALTER TABLE widget_config ADD COLUMN hijriDaysOffset INTEGER`,
        `ALTER TABLE widget_hijri_today ADD COLUMN ramadanStartISO TEXT`,
        `ALTER TABLE widget_hijri_today ADD COLUMN ramadanLength INTEGER`,
        `ALTER TABLE widget_config ADD COLUMN city TEXT`,
      ]) {
        await db.execAsync(alter).catch(() => {});
      }
      await db.withTransactionAsync(async () => {
        await db.runAsync(`DELETE FROM widget_important_days`);
        for (let i = 0; i < days.length; i++) {
          const d = days[i];
          await db.runAsync(
            `INSERT INTO widget_important_days (id, name, hijriLabel, dateISO, sort) VALUES (?,?,?,?,?)`,
            [d.id, d.name, d.hijriLabel, d.dateISO, i]
          );
        }
        // The Gregorian date the label was computed for, so a widget waking after
        // midnight can tell the stored label is yesterday's and recompute instead.
        // The Ramadan window lets the iOS widget count Ramadan days as the app does.
        await db.runAsync(
          `INSERT OR REPLACE INTO widget_hijri_today (id, hijriLabel, dateInt, ramadanStartISO, ramadanLength) VALUES (1, ?, ?, ?, ?)`,
          [
            h.hijriLabel,
            dateToInt(timeZonedNow(timezone)),
            ramadan.ramadanStartISO,
            ramadan.ramadanLength,
          ]
        );
        // The numeral preference, so Kotlin-rendered digits match the in-app setting.
        // On Android the widget's language travels in the snapshot file; iOS follows the device.
        // Timezone and Hijri offset travel with the config so widgets key their "today"
        // off the user's location the way the app does, not off the device zone.
        await db.runAsync(
          `INSERT OR REPLACE INTO widget_config (id, useWesternNumerals, timezone, hijriDaysOffset, city) VALUES (1, ?, ?, ?, ?)`,
          [useWesternNumerals, timezone, hijriDaysOffset, city]
        );
      });
    });
    await syncSavedPlaces();
    if (Platform.OS === PlatformType.IOS) {
      await syncAthkarSpans();
      reloadAllWidgets();
    } else {
      // The Android widgets read a file, not these tables. Resolved at call time
      // because the snapshot module imports this one for its builders.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const m = require("@/services/widgetSnapshot") as typeof import("@/services/widgetSnapshot");
      await m.writeWidgetSnapshot();
      await refreshAllWidgets();
    }
  } catch (e) {
    // Failed sync = stale/empty widgets until the next trigger.
    log.e("Sync", "widget payload sync failed", e instanceof Error ? e : undefined);
  }
};

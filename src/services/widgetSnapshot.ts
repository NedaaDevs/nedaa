import { addDays, subDays } from "date-fns";
import { toZonedTime } from "date-fns-tz";
import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { AthkarDB } from "@/services/athkar-db";
import { PrayerTimesDB } from "@/services/db";
import { PlacesDB } from "@/services/places-db";
import { QadaDB } from "@/services/qada-db";
import { widgetCity } from "@/services/widgetCity";
import {
  buildHijriTodayPayload,
  buildImportantDaysPayload,
  buildRamadanPayload,
} from "@/services/widgetPayloads";
import {
  athkarDayAt,
  buildWidgetSnapshot,
  snapshotDates,
  todayUtcBounds,
  writeSnapshotFile,
} from "@/services/widgetSnapshotFile";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { useQadaStore } from "@/stores/qada";
import { AppLogger } from "@/utils/appLogger";
import { dateToInt } from "@/utils/date";
import { errorText } from "@/utils/errorText";
import { refreshAllWidgets } from "expo-widgets";

import type { SnapshotPlaceInput, WidgetSnapshotInputs } from "@/services/widgetSnapshotFile";

const log = AppLogger.create("widgets");
let pendingWrite: Promise<void> = Promise.resolve();

/** The saved places with the days the widgets draw, each by its own calendar. */
const gatherPlaces = async (nowMs: number): Promise<SnapshotPlaceInput[]> => {
  const places: SnapshotPlaceInput[] = [];
  try {
    for (const place of await PlacesDB.readWidgetPlaces()) {
      const dates = snapshotDates(nowMs, place.timezone);
      places.push({
        ...place,
        prayerDays: await PlacesDB.readDays(place.id, dates[0], dates[dates.length - 1]),
      });
    }
  } catch (e) {
    // The user's own times still reach the widgets.
    log.w("Snapshot", `saved places read failed: ${errorText(e)}`);
  }
  return places;
};

// Each database read completes before the next begins: the two locks are non-reentrant
// and nesting one run() inside another deadlocks.
const gatherSnapshotInputs = async (): Promise<WidgetSnapshotInputs> => {
  const t = i18n.t.bind(i18n);
  const nowMs = Date.now();
  const { hijriDaysOffset } = useAppStore.getState();
  const timezone = useLocationStore.getState().locationDetails.timezone;
  const useWesternNumerals = usePreferencesStore.getState().useWesternNumerals;
  const zonedNow = toZonedTime(nowMs, timezone);

  // Yesterday too: before today's Fajr the athkar period is yesterday's evening.
  const prayerDays = await PrayerTimesDB.getPrayerTimesByDateRange(
    dateToInt(subDays(zonedNow, 1)),
    dateToInt(addDays(zonedNow, 2))
  );
  // The counts of the day the current period credits, which is yesterday before Fajr.
  const athkar = await AthkarDB.getWidgetSnapshotData(athkarDayAt(nowMs, prayerDays, timezone));
  const { startIso, endIso } = todayUtcBounds(nowMs, timezone);
  const qadaCompletedToday = await QadaDB.getCompletedCountBetween(startIso, endIso);
  const { totalMissed, totalCompleted } = useQadaStore.getState();
  const qadaLedger = await QadaDB.getWidgetLedger();
  const places = await gatherPlaces(nowMs);
  const hijri = buildHijriTodayPayload(t, timezone, hijriDaysOffset);

  return {
    nowMs,
    timezone,
    hijriDaysOffset,
    useWesternNumerals,
    // The text below is written in the app's language.
    language: i18n.language,
    // The place the stored times belong to, as the app names it.
    city: widgetCity(t),
    prayerDays,
    hijriLabel: hijri.hijriLabel,
    hijriDate: hijri.hijriDate,
    importantDays: buildImportantDaysPayload(t, timezone, hijriDaysOffset),
    ramadan: buildRamadanPayload({ timezone, hijriDaysOffset }),
    athkar,
    qadaTotals: { totalMissed, totalCompleted },
    qadaCompletedToday,
    qadaLedger,
    places,
  };
};

// Android only: both values describe Android components. Widgets are decoration, so a
// failure here is logged and the previous snapshot stays on disk.
export const writeWidgetSnapshot = async (): Promise<void> => {
  if (Platform.OS !== PlatformType.ANDROID) return;
  // Store actions and app lifecycle events can overlap. Queue the full read/write
  // so they cannot replace each other's temp file or publish an older read last.
  pendingWrite = pendingWrite.then(async () => {
    try {
      await writeSnapshotFile(buildWidgetSnapshot(await gatherSnapshotInputs()));
    } catch (e) {
      log.e("Snapshot", "widget snapshot write failed", e instanceof Error ? e : undefined);
    }
  });
  await pendingWrite;
};

// Write then repaint. Repaints Android only: iOS widgets read the database tables and
// their WidgetKit reload budget must not be spent on Android-side changes.
// Never throws: callers are a headless task and fire-and-forget store actions, and a
// failed repaint must not stop the work that follows it.
export const syncWidgetSnapshot = async (): Promise<void> => {
  if (Platform.OS !== PlatformType.ANDROID) return;
  await writeWidgetSnapshot();
  try {
    await refreshAllWidgets();
  } catch (e) {
    log.e("Snapshot", "widget repaint failed", e instanceof Error ? e : undefined);
  }
};

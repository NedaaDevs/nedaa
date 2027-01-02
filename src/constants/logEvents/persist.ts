import { FEEDBACK_DRAFT_KEY } from "@/constants/Feedback";
import { PRIOR_STATE_KEY } from "@/constants/FirstVersion";
import { LISTEN_PLACE_STORE, LISTEN_SAVED_STORE } from "@/constants/QuranListen";
import {
  ALARM_GUIDE_STORE_KEY,
  ALARM_SETTINGS_STORE_KEY,
  ATHKAR_STORE_KEY,
  CITY_CHECK_STORE_KEY,
  EMERGENCY_QUIET_STORE_KEY,
  HIDE_AYAHS_HINT_STORE_KEY,
  NOTIFICATION_STORE_KEY,
  PREFERENCES_STORE_KEY,
  QURAN_STORE_KEY,
  QURAN_BOOKMARKS_STORE_KEY,
  QURAN_READER_STORE_KEY,
  SAVED_PLACES_STORE_KEY,
} from "@/constants/DB";
import type { LogEventSpec } from "@/constants/LogEvents";

export const PERSIST_STORE = {
  ALARM: "alarm-storage",
  ALARM_GUIDE: ALARM_GUIDE_STORE_KEY,
  ALARM_SETTINGS: ALARM_SETTINGS_STORE_KEY,
  ALARM_STREAK: "alarm-streak-storage",
  APP: PRIOR_STATE_KEY.APP,
  ATHKAR_AUDIO: "athkar-audio-storage",
  ATHKAR: ATHKAR_STORE_KEY,
  CITY_CHECK: CITY_CHECK_STORE_KEY,
  COMPASS: "compass-storage",
  CUSTOM_SOUNDS: "custom-sounds-storage",
  DEBUG_MODE: "debug-mode-storage",
  EMERGENCY_QUIET: EMERGENCY_QUIET_STORE_KEY,
  FEEDBACK_DRAFT: FEEDBACK_DRAFT_KEY,
  FEEDBACK_PROMPTS: "feedback-prompts-storage",
  HIDE_AYAHS_HINT: HIDE_AYAHS_HINT_STORE_KEY,
  LOCATION: PRIOR_STATE_KEY.LOCATION,
  NOTIFICATION: NOTIFICATION_STORE_KEY,
  PRAYER_TIMES: "prayerTimes-storage",
  PREFERENCES: PREFERENCES_STORE_KEY,
  PROVIDER_SETTINGS: "provider-settings",
  QADA: "qada-storage",
  QURAN: QURAN_STORE_KEY,
  QURAN_AUDIO: "quran-audio-storage",
  QURAN_BOOKMARKS: QURAN_BOOKMARKS_STORE_KEY,
  QURAN_DOWNLOAD: "quran-download-storage",
  QURAN_HIGHLIGHTS: "quran-highlights",
  QURAN_LISTEN_PLACE: LISTEN_PLACE_STORE.NAME,
  QURAN_LISTEN_SAVED: LISTEN_SAVED_STORE.NAME,
  QURAN_READER: QURAN_READER_STORE_KEY,
  QURAN_REMINDERS: "quran-reminders-storage",
  SAVED_PLACES: SAVED_PLACES_STORE_KEY,
  UMRAH_GUIDE: "umrah-guide-storage",
  UPDATE_CHECK: "update-check-storage",
} as const;
export type PersistStore = (typeof PERSIST_STORE)[keyof typeof PERSIST_STORE];

export const PERSIST_FAILURE = {
  READ: "read",
  MIGRATION: "migration",
  REPAIR: "repair",
} as const;
export type PersistFailure = (typeof PERSIST_FAILURE)[keyof typeof PERSIST_FAILURE];

export const PERSIST_LOG_EVENT = {
  PERSIST_HYDRATE_FAILED: {
    name: "persist.hydrate_failed",
    area: "app",
    level: "WARN",
    fields: { store: PERSIST_STORE, kind: PERSIST_FAILURE, version: "number" },
  },
} as const satisfies Record<string, LogEventSpec>;

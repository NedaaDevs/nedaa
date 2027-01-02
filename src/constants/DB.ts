export const DB_NAME = "nedaa.db" as const;
export const TABLE_NAME = "prayer_times" as const;
// The saved places and their days, which the widgets read too.
export const SAVED_PLACES_TABLE = "saved_places" as const;
export const PLACE_TIMES_TABLE = "place_times" as const;
export const ATHKAR_DB_NAME = "athkar.db" as const;
export const SQLITE_BEGIN_IMMEDIATE = "BEGIN IMMEDIATE;" as const;

// The athkar period spans the iOS widgets read from nedaa.db; column order
// matches AthkarPeriods.columns in the widget extension.
export const WIDGET_ATHKAR_PERIODS_TABLE = "widget_athkar_periods" as const;
export const WIDGET_ATHKAR_PERIODS_COLUMNS = {
  fromMs: "INTEGER",
  untilMs: "INTEGER",
  period: "TEXT",
  day: "INTEGER",
} as const;

export const ATHKAR_STREAK_TABLE = "athkar_streak" as const;
export const ATHKAR_COMPLETED_DAYS_TABLE = "athkar_completed_days" as const;
export const ATHKAR_DAILY_ITEMS_TABLE = "athkar_daily_items" as const;
export const ATHKAR_STREAK_CREDITS_TABLE = "athkar_streak_credits" as const;
export const ATHKAR_PENDING_TAKEBACKS_TABLE = "athkar_pending_takebacks" as const;
export const ATHKAR_KEPT_FINISHES_TABLE = "athkar_kept_finishes" as const;
export const ATHKAR_AUDIO_DOWNLOADS_TABLE = "athkar_audio_downloads" as const;

export const HISN_MUSLIM_DB_NAME = "hisn-muslim.db" as const;
// Bump on any change to the bundled DB: HISN_VERSES pairs verses by row id.
export const HISN_MUSLIM_DB_VERSION = 1;
export const MY_ATHKAR_TABLE = "my_athkar" as const;
export const MY_ATHKAR_DAILY_TABLE = "my_athkar_daily" as const;

export const CUSTOM_ATHKAR_GROUPS_TABLE = "custom_athkar_groups" as const;
export const CUSTOM_ATHKAR_ITEMS_TABLE = "custom_athkar_items" as const;
export const CUSTOM_ATHKAR_DAILY_TABLE = "custom_athkar_daily" as const;

export const QURAN_DB_GATE_DELAY_MS = 300;
export const QURAN_DB_NAME = "quran.db" as const;

// expo-sqlite's error code and message, on iOS and Android, for a call on a
// closed connection.
export const SQLITE_CLOSED_RESOURCE = {
  CODE: "ERR_ACCESS_CLOSED_RESOURCE",
  MESSAGE: "Access to closed resource",
} as const;

export const CITIES_SEED_DB_NAME = "cities-seed.db" as const;
export const CITIES_DB_NAME = "cities.db" as const;

// Open options for any connection whose schema has an FTS5 table. expo-sqlite's close sweep
// finalizes every statement on the connection, FTS5's internal ones included, and FTS5 frees
// the same pointers again on disconnect — the double free aborts the process.
export const FTS_DB_OPEN_OPTIONS = {
  useNewConnection: true,
  finalizeUnusedStatementsBeforeClosing: false,
} as const;

// expo-sqlite's key-value file for the city-check memory, kept out of backup.
export const CITY_CHECK_STORAGE_DB_NAME = "CityCheckStorage" as const;
export const CITY_CHECK_STORE_KEY = "city-check-storage" as const;

// The alarm guide's seen mark, in the shared kv-store file.
export const ALARM_GUIDE_STORE_KEY = "alarm-guide-storage" as const;

// The Hide ayahs hint's seen mark, in the shared kv-store file.
export const HIDE_AYAHS_HINT_STORE_KEY = "hide-ayahs-hint-storage" as const;

// Emergency quiet's monthly allowance and uses, in the shared kv-store file.
export const EMERGENCY_QUIET_STORE_KEY = "emergency-quiet-storage" as const;

// Today's reader settings, as 2.x saved them, in the shared kv-store file.
export const QURAN_STORE_KEY = "quran-storage" as const;
// The engine reader's settings, in the shared kv-store file.
export const QURAN_READER_STORE_KEY = "quran-reader" as const;
// The Mushaf bookmarks and their colour labels, in the shared kv-store file.
export const QURAN_BOOKMARKS_STORE_KEY = "quran-bookmarks" as const;

// Saved records of the stores a screen waits on, in the shared kv-store file.
export const ALARM_SETTINGS_STORE_KEY = "alarm-settings-storage" as const;
export const PREFERENCES_STORE_KEY = "display-storage" as const;
export const ATHKAR_STORE_KEY = "athkar-storage" as const;
export const NOTIFICATION_STORE_KEY = "notification-storage" as const;

// The places saved beside the user's own, in the shared kv-store file.
export const SAVED_PLACES_STORE_KEY = "saved-places-storage" as const;

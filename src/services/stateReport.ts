import * as Notifications from "expo-notifications";
import { File, Paths } from "expo-file-system";
import { defaultDatabaseDirectory } from "expo-sqlite";

import { getForegroundPermissionsAsync } from "@/adapters/location";
import { isTuned } from "@/components/calculation/tuning";
import { ATHKAR_DB_NAME, DB_NAME } from "@/constants/DB";
import { getDirectory } from "@/services/db";
import { readReportLine } from "@/services/reportSections";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useQuranStore } from "@/stores/quran";
import { describeAlarmPermissions } from "@/utils/alarmReport";
import { AppLogger } from "@/utils/appLogger";
import { deviceTimeZone } from "@/utils/date";
import { toFileUri } from "@/utils/fileUri";
import { placeFromFacts } from "@/utils/placeFromFacts";

export const PHONE_STATE_REPORT_SECTION = "phone-state";

/** For a value that is not a whole number, so no coordinate passes. */
const NOT_A_COUNT = "?";
const BYTES_PER_KB = 1024;
const BYTES_PER_MB = BYTES_PER_KB * 1024;
const MINUTES_PER_HOUR = 60;

/** The file expo-sqlite's key-value store keeps the saved settings in. */
const SETTINGS_DB_NAME = "ExpoSQLiteStorage";

/** Reported databases, labelled in place of their file names. */
const REPORT_DATABASE = {
  times: DB_NAME,
  athkar: ATHKAR_DB_NAME,
} as const;

const count = (value: unknown): string =>
  Number.isSafeInteger(value) ? String(value) : NOT_A_COUNT;

const kilobytes = (bytes: number | null | undefined): string =>
  bytes == null ? "none" : `${Math.round(bytes / BYTES_PER_KB)}KB`;

/** "+03:00" for UTC+3; only the offset, never the zone's name. */
const utcOffset = (date: Date): string => {
  const minutes = -date.getTimezoneOffset();
  const sign = minutes < 0 ? "-" : "+";
  const hours = String(Math.floor(Math.abs(minutes) / MINUTES_PER_HOUR)).padStart(2, "0");
  const rest = String(Math.abs(minutes) % MINUTES_PER_HOUR).padStart(2, "0");
  return `${sign}${hours}:${rest}`;
};

const describePermissions = async (): Promise<string> => {
  const [notifications, location] = await Promise.all([
    Notifications.getPermissionsAsync(),
    getForegroundPermissionsAsync(),
  ]);
  return `permissions: notifications=${notifications.status} location=${location.status}`;
};

const describeAlarm = async (): Promise<string> =>
  `alarm: ${(await describeAlarmPermissions()).join(", ")}`;

const describeFreeSpace = (): string =>
  `storage: free=${count(Math.floor(Paths.availableDiskSpace / BYTES_PER_MB))}MB`;

/** The main file and its write-ahead log of unmerged writes. */
const describeDatabase = (directory: string, name: string): string => {
  const sizeOf = (fileName: string) => {
    const file = new File(toFileUri(directory), fileName);
    return file.exists ? file.size : null;
  };
  return `${kilobytes(sizeOf(name))}(wal ${kilobytes(sizeOf(`${name}-wal`))})`;
};

const describeDatabases = async (): Promise<string> => {
  const directory = await getDirectory();
  const sizes = Object.entries(REPORT_DATABASE).map(
    ([label, name]) => `${label}=${describeDatabase(directory, name)}`
  );
  sizes.push(`settings=${describeDatabase(defaultDatabaseDirectory, SETTINGS_DB_NAME)}`);
  return `databases: ${sizes.join(" ")}`;
};

const describeLanguage = (): string => `language: app=${useAppStore.getState().locale}`;

/** The place's zone is compared, never written: it names a region. */
const describeTime = (): string => {
  const placeZone = useLocationStore.getState().locationDetails.timezone;
  return `time: utcOffset=${utcOffset(new Date())} placeZoneIsPhoneZone=${placeZone === deviceTimeZone()}`;
};

const describeHijri = (): string =>
  `hijri: offset=${count(useAppStore.getState().hijriDaysOffset)}`;

const describeReader = (): string => `reader: mode=${useQuranStore.getState().readerMode}`;

/** Device or chosen, and never the place itself. */
const describePlace = (): string => `place: mode=${useLocationStore.getState().locationMode}`;

const describeTimesSource = (): string => {
  const { usingDefaultLocation, timesCoords, timesSplit } = usePrayerTimesStore.getState();
  const { getCurrentProviderKey, getCurrentSettings } = useProviderSettingsStore.getState();
  const settings = getCurrentSettings();
  const place = placeFromFacts({ usingDefaultLocation, hasCoords: timesCoords !== null });
  return [
    `times: provider=${getCurrentProviderKey() ?? "none"}`,
    `method=${count(settings?.method)}`,
    `madhab=${count(settings?.madhab)}`,
    `latitudeAdjustment=${count(settings?.latitudeAdjustment)}`,
    `midnightMode=${count(settings?.midnightMode)}`,
    `tuned=${isTuned(settings?.tune)}`,
    `place=${place}`,
    `split=${timesSplit}`,
  ].join(" ");
};

/** Each read with the name its failure line carries. */
const STATE_READS: readonly (readonly [string, () => string | Promise<string>])[] = [
  ["permissions", describePermissions],
  ["alarm", describeAlarm],
  ["storage", describeFreeSpace],
  ["databases", describeDatabases],
  ["language", describeLanguage],
  ["time", describeTime],
  ["hijri", describeHijri],
  ["reader", describeReader],
  ["place", describePlace],
  ["times", describeTimesSource],
];

/** The grants, room and settings that shape what the app can do now. */
export const describePhoneState = async (): Promise<string> =>
  (await Promise.all(STATE_READS.map(([name, read]) => readReportLine(name, read)))).join("\n");

AppLogger.registerReportSection(PHONE_STATE_REPORT_SECTION, describePhoneState);

import * as ExpoAlarm from "expo-alarm";
import * as Application from "expo-application";
import * as Clipboard from "expo-clipboard";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import { Platform, Share } from "react-native";

import { PlatformType } from "@/enums/app";
import { AppLogger } from "@/utils/appLogger";
import { cleanError } from "@/utils/logEvent";
import { writeFileSync } from "@/utils/writeFileSync";

const log = AppLogger.create("alarm");
export { log as alarmLog };

// The native log keeps at most 500 lines of up to ~150 characters, so this
// tail holds the whole file and a report carries every native line still kept.
const NATIVE_LOG_TAIL_CHARS = 80 * 1024;

/** The log's last `NATIVE_LOG_TAIL_CHARS`, starting at a whole line. */
const nativeLogTail = (text: string): string => {
  if (text.length <= NATIVE_LOG_TAIL_CHARS) return text;
  const tail = text.slice(-NATIVE_LOG_TAIL_CHARS);
  return `…[earlier entries trimmed]\n${tail.slice(tail.indexOf("\n") + 1)}`;
};

// The native alarm log records athan broadcasts, service starts, MediaPlayer state, and
// audio focus — background activity no JS logger sees, because JS is not running for it.
// Without this section a crash in that path leaves nothing in the shared report.
AppLogger.registerReportSection("alarm-native", async () => {
  const text = ExpoAlarm.getPersistentLog();
  return text ? nativeLogTail(text) : "(empty)";
});

export const ISSUE_CATEGORIES = [
  "alarm_not_firing",
  "wrong_time",
  "no_sound",
  "cant_dismiss",
  "other",
] as const;

export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

/**
 * What the system lets alarms do. Without the native module every grant reads as a
 * refusal, so that case is named on its own.
 */
export const describeAlarmPermissions = async (): Promise<string[]> => {
  if (!ExpoAlarm.isNativeModuleAvailable()) return ["Alarm module: not in this build"];
  const lines = [`Authorization: ${await ExpoAlarm.getAuthorizationStatus()}`];
  if (Platform.OS === PlatformType.IOS) {
    // AlarmKit alarms are silent while Live Activities are off.
    const liveActivities = await ExpoAlarm.areLiveActivitiesEnabled();
    lines.push(`Live Activities: ${liveActivities ? "on" : "off"}`);
  }
  if (Platform.OS === PlatformType.ANDROID) {
    lines.push(
      `Exact Alarms: ${ExpoAlarm.canScheduleExactAlarms()}`,
      `Battery Exempt: ${ExpoAlarm.isBatteryOptimizationExempt()}`,
      `Full Screen: ${ExpoAlarm.canUseFullScreenIntent()}`
    );
  }
  return lines;
};

/** The error's type and masked message, safe to keep in a log line. */
const failureText = (error: unknown): string => {
  const { type, message } = cleanError(error);
  return `${type} "${message}"`;
};

export async function getAlarmDiagnosticReport(category?: IssueCategory): Promise<string> {
  const sections: string[] = [];

  const appVersion = Application.nativeApplicationVersion ?? "unknown";
  const buildNumber = Application.nativeBuildVersion ?? "unknown";
  const deviceModel = Device.modelName ?? "unknown";
  const deviceBrand = Device.brand ?? "";
  const osVersion = Device.osVersion ?? "unknown";

  sections.push("=== NEDAA ALARM DIAGNOSTIC REPORT ===");
  sections.push(`Generated: ${new Date().toISOString()}`);
  if (category) {
    sections.push(`Issue: ${category}`);
  }
  sections.push("");

  sections.push("--- App & Device ---");
  sections.push(`App Version: ${appVersion} (${buildNumber})`);
  sections.push(`Device: ${deviceBrand} ${deviceModel}`);
  sections.push(`OS: ${Platform.OS} ${osVersion}`);
  sections.push(`Native Module: ${ExpoAlarm.isNativeModuleAvailable()}`);
  sections.push("");

  try {
    const grants = await describeAlarmPermissions();
    sections.push("--- Permissions ---", ...grants, "");
  } catch (e) {
    sections.push(`--- Permissions (error: ${failureText(e)}) ---`);
    sections.push("");
  }

  try {
    const alarmIds = await ExpoAlarm.getScheduledAlarmIds();
    sections.push("--- Scheduled Alarms ---");
    sections.push(`Count: ${alarmIds.length}`);
    sections.push(`IDs: ${alarmIds.join(", ") || "(none)"}`);
    const nextAlarmTime = ExpoAlarm.getNextAlarmTime();
    if (nextAlarmTime) {
      sections.push(`Next Alarm: ${new Date(nextAlarmTime).toISOString()}`);
    }
    sections.push("");
  } catch (e) {
    sections.push(`--- Scheduled Alarms (error: ${failureText(e)}) ---`);
    sections.push("");
  }

  try {
    const pending = await ExpoAlarm.getPendingChallenge();
    sections.push("--- Pending Challenge ---");
    if (pending) {
      sections.push(`Alarm ID: ${pending.alarmId}`);
      sections.push(`Type: ${pending.alarmType}`);
      sections.push(`Timestamp: ${new Date(pending.timestamp).toISOString()}`);
    } else {
      sections.push("(none)");
    }
    sections.push("");
  } catch (e) {
    sections.push(`--- Pending Challenge (error: ${failureText(e)}) ---`);
    sections.push("");
  }

  sections.push("--- Native Logs ---");
  try {
    const nativeLog = ExpoAlarm.getPersistentLog();
    sections.push(nativeLog || "(empty)");
  } catch (e) {
    sections.push(`(error: ${failureText(e)})`);
  }
  sections.push("");

  // iOS OSLog entries (AlarmObserver, audio, intents) live separately from the
  // persistent file above; on Android this returns nothing and the section is skipped.
  try {
    const nativeEntries = await ExpoAlarm.getNativeLogs();
    if (nativeEntries.length > 0) {
      sections.push("--- Native OSLog ---");
      for (const entry of nativeEntries) {
        const suffix = entry.error ? ` | ${entry.error}` : "";
        sections.push(
          `${entry.timestamp} [${entry.level}] ${entry.category}: ${entry.message}${suffix}`
        );
      }
      sections.push("");
    }
  } catch (e) {
    sections.push(`--- Native OSLog (error: ${failureText(e)}) ---`);
    sections.push("");
  }

  sections.push("--- App Logs ---");
  try {
    const logText = await log.getLogText();
    sections.push(logText || "(empty)");
  } catch (e) {
    sections.push(`(error: ${failureText(e)})`);
  }
  sections.push("");

  return sections.join("\n");
}

export async function copyAlarmReport(category?: IssueCategory): Promise<boolean> {
  try {
    const report = await getAlarmDiagnosticReport(category);
    await Clipboard.setStringAsync(report);
    return true;
  } catch (e) {
    log.e("Report", `copy failed: ${failureText(e)}`);
    return false;
  }
}

export async function shareAlarmReport(category?: IssueCategory): Promise<void> {
  try {
    const report = await getAlarmDiagnosticReport(category);

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const fileName = `nedaa-alarm-report-${timestamp}.txt`;
    const file = new File(Paths.cache, fileName);

    try {
      file.create();
    } catch {
      // file may already exist
    }
    writeFileSync(file, report);

    if (Platform.OS === PlatformType.IOS) {
      await Share.share({ url: file.uri });
    } else {
      await Share.share({ message: report, title: fileName });
    }
  } catch (e) {
    log.e("Report", `share failed: ${failureText(e)}`);
  }
}

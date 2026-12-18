import { FEEDBACK_AREA } from "@/constants/Feedback";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { getAlarmDiagnosticReport, type IssueCategory } from "@/utils/alarmReport";
import { cleanError } from "@/utils/logEvent";

/**
 * One report line, or a read failure with URLs, paths and digits masked.
 * Other section lines can still render.
 */
export const readReportLine = async (
  name: string,
  read: () => string | Promise<string>
): Promise<string> => {
  try {
    return await read();
  } catch (error) {
    const { type, message } = cleanError(error);
    return `${name}: read failed ${type} "${message}"`;
  }
};

/** What a report about an area carries ahead of the log bundle, if anything. */
export const buildAreaSection = async (
  area: string | undefined,
  alarmIssue?: IssueCategory
): Promise<string | undefined> => {
  if (area === FEEDBACK_AREA.ALARMS) return getAlarmDiagnosticReport(alarmIssue);
  if (area === FEEDBACK_AREA.ATHKAR) {
    const { selectedReciterId, playbackMode } = useAthkarAudioStore.getState();
    return [
      "--- Athkar Audio ---",
      `Reciter: ${selectedReciterId ?? "(none)"}`,
      `Mode: ${playbackMode}`,
    ].join("\n");
  }
  return undefined;
};

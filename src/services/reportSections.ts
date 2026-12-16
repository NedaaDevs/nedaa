import { FEEDBACK_AREA } from "@/constants/Feedback";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { getAlarmDiagnosticReport, type IssueCategory } from "@/utils/alarmReport";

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

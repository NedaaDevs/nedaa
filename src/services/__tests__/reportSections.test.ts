import { PLAYBACK_MODE } from "@/constants/AthkarAudio";
import { FEEDBACK_AREA } from "@/constants/Feedback";
import { buildAreaSection } from "@/services/reportSections";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { getAlarmDiagnosticReport } from "@/utils/alarmReport";

jest.mock("@/utils/alarmReport", () => ({
  getAlarmDiagnosticReport: jest.fn(),
}));

const ALARM_REPORT = "=== NEDAA ALARM DIAGNOSTIC REPORT ===\nIssue: no_sound";

beforeEach(() => {
  jest.mocked(getAlarmDiagnosticReport).mockReset().mockResolvedValue(ALARM_REPORT);
});

describe("buildAreaSection", () => {
  it("gives the alarm report, with the issue picked, for Alarms", async () => {
    await expect(buildAreaSection(FEEDBACK_AREA.ALARMS, "no_sound")).resolves.toBe(ALARM_REPORT);
    expect(getAlarmDiagnosticReport).toHaveBeenCalledWith("no_sound");
  });

  it("gives the reciter and the playback mode for Athkar", async () => {
    useAthkarAudioStore.setState({
      selectedReciterId: "reciter-1",
      playbackMode: PLAYBACK_MODE.MANUAL,
    });

    const section = await buildAreaSection(FEEDBACK_AREA.ATHKAR);

    expect(section).toContain("Reciter: reciter-1");
    expect(section).toContain(`Mode: ${PLAYBACK_MODE.MANUAL}`);
    expect(getAlarmDiagnosticReport).not.toHaveBeenCalled();
  });

  it("adds nothing for another area, or none", async () => {
    await expect(buildAreaSection(FEEDBACK_AREA.QIBLA)).resolves.toBeUndefined();
    await expect(buildAreaSection(undefined)).resolves.toBeUndefined();
    expect(getAlarmDiagnosticReport).not.toHaveBeenCalled();
  });
});

import { PLAYBACK_MODE } from "@/constants/AthkarAudio";
import { FEEDBACK_AREA } from "@/constants/Feedback";
import { buildAreaSection, readReportLine } from "@/services/reportSections";
import { useAthkarAudioStore } from "@/stores/athkar-audio";
import { getAlarmDiagnosticReport } from "@/utils/alarmReport";

jest.mock("@/utils/alarmReport", () => ({
  getAlarmDiagnosticReport: jest.fn(),
}));

const ALARM_REPORT = "=== NEDAA ALARM DIAGNOSTIC REPORT ===\nIssue: no_sound";

beforeEach(() => {
  jest.mocked(getAlarmDiagnosticReport).mockReset().mockResolvedValue(ALARM_REPORT);
});

describe("readReportLine", () => {
  it("gives the line a read returns", async () => {
    await expect(readReportLine("hijri", () => "hijri: offset=1")).resolves.toBe("hijri: offset=1");
  });

  it.each([
    ["cannot open /var/mobile/Containers/Data/notes.db", "cannot open <path>"],
    ["cannot load https://example.test/input", "cannot load <url>"],
    ["cannot parse 21.4225", "cannot parse <num>"],
  ])("masks sensitive text in a failed read (%s)", async (message, masked) => {
    const line = await readReportLine("databases", () => {
      throw new TypeError(message);
    });

    expect(line).toBe(`databases: read failed TypeError "${masked}"`);
  });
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

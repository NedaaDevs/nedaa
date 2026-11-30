import DhikrBoard from "@/components/alarm/challenges/DhikrBoard";
import { TASK_BOARDS } from "@/components/alarm/challenges/taskBoards";
import { WAKE_TASK_ID, WAKE_TASK_IDS } from "@/constants/WakeTask";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const LANGUAGES = [AppLocale.EN, AppLocale.AR] as const;

describe("TASK_BOARDS", () => {
  it("runs the dhikr word board for an alarm's dhikr task", () => {
    expect(TASK_BOARDS[WAKE_TASK_ID.DHIKR].Component).toBe(DhikrBoard);
  });

  it.each(WAKE_TASK_IDS)("gives %s a name and a description in English and Arabic", (id) => {
    const { titleKey, aboutKey } = TASK_BOARDS[id];
    for (const lng of LANGUAGES) {
      expect(i18n.exists(titleKey, { lng })).toBe(true);
      // The tap description is counted, so it resolves only with a count.
      expect(i18n.exists(aboutKey, { lng, count: 2 })).toBe(true);
    }
  });

  it("describes each task with its own copy", () => {
    const abouts = WAKE_TASK_IDS.map((id) => i18n.t(TASK_BOARDS[id].aboutKey, { count: 2 }));
    expect(new Set(abouts).size).toBe(WAKE_TASK_IDS.length);
  });
});

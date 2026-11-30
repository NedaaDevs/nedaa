import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FC } from "react";

import DhikrBoard from "@/components/alarm/challenges/DhikrBoard";
import MathBoard from "@/components/alarm/challenges/MathBoard";
import PatternBoard from "@/components/alarm/challenges/PatternBoard";
import PrayersBoard from "@/components/alarm/challenges/PrayersBoard";
import TapBoard from "@/components/alarm/challenges/TapBoard";
import { TASK_BOARDS, type BoardProps } from "@/components/alarm/challenges/taskBoards";
import { WAKE_TASK_ID, WAKE_TASK_IDS } from "@/constants/WakeTask";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const LANGUAGES = [AppLocale.EN, AppLocale.AR] as const;

/** wake-task-boards.tsv's board column: Kotlin Kind names, lowercased. */
const FIXTURE_BOARD: Record<string, FC<BoardProps>> = {
  tap: TapBoard,
  math_cards: MathBoard,
  pattern: PatternBoard,
  dhikr: DhikrBoard,
  prayers: PrayersBoard,
};

// NativeBoardsTest reads the same table for Android's kindOf.
const sharedBoards = (): [string, string][] =>
  readFileSync(
    join(
      __dirname,
      "..",
      "..",
      "..",
      "..",
      "modules",
      "expo-alarm",
      "fixtures",
      "wake-task-boards.tsv"
    ),
    "utf8"
  )
    .split("\n")
    .slice(1)
    .filter((line) => line.length > 0)
    .map((line) => {
      const [id, , , board] = line.split("\t");
      return [id, board];
    });

describe("TASK_BOARDS", () => {
  it("runs the board the shared table names for each task", () => {
    const boardOf = new Map(sharedBoards());
    expect([...boardOf.keys()]).toEqual([...WAKE_TASK_IDS]);
    for (const id of WAKE_TASK_IDS) {
      expect(TASK_BOARDS[id].Component).toBe(FIXTURE_BOARD[boardOf.get(id) ?? ""]);
    }
  });

  it("runs the dhikr word board for an alarm's dhikr task", () => {
    expect(TASK_BOARDS[WAKE_TASK_ID.DHIKR].Component).toBe(DhikrBoard);
  });

  it.each(WAKE_TASK_IDS)("gives %s a name and a description in English and Arabic", (id) => {
    const { titleKey, aboutKey } = TASK_BOARDS[id];
    for (const lng of LANGUAGES) {
      expect(i18n.exists(titleKey, { lng, fallbackLng: false })).toBe(true);
      // The tap description is counted, so it resolves only with a count.
      expect(i18n.exists(aboutKey, { lng, fallbackLng: false, count: 2 })).toBe(true);
    }
  });

  it("describes each task with its own copy", () => {
    const abouts = WAKE_TASK_IDS.map((id) => i18n.t(TASK_BOARDS[id].aboutKey, { count: 2 }));
    expect(new Set(abouts).size).toBe(WAKE_TASK_IDS.length);
  });
});

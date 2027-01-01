import { screen } from "@testing-library/react-native";
import { CHALLENGE_DIFFICULTY } from "expo-alarm";

import { RingingColumn } from "@/components/alarm/RingingColumn";
import RingingGround from "@/components/alarm/RingingGround";
import TaskShell from "@/components/alarm/challenges/TaskShell";
import { WAKE_TASK_ID } from "@/constants/WakeTask";
import { BOARD_PART, PATTERN_PART } from "@/constants/WakeTaskBoards";
import { TASK_SHELL_MODE } from "@/constants/WakeTaskShell";
import { styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, setWindow, WINDOWS, type WindowSize } from "@/test-helpers/window";
import type { WakeTask } from "@/types/alarm";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const difficulty = CHALLENGE_DIFFICULTY.EASY;
/** A card or pad, whose height grows with the board. */
const TOUCHED: [string, WakeTask, string][] = [
  ["math", { id: WAKE_TASK_ID.MATH, difficulty, steps: 1 }, BOARD_PART.ANSWER_CARD],
  ["dhikr", { id: WAKE_TASK_ID.DHIKR, steps: 1 }, BOARD_PART.ANSWER_CARD],
  ["pattern", { id: WAKE_TASK_ID.PATTERN, difficulty, steps: 1 }, PATTERN_PART.PAD],
  ["prayers", { id: WAKE_TASK_ID.PRAYERS }, BOARD_PART.ANSWER_CARD],
];

const draw = async (task: WakeTask, window: WindowSize) => {
  await setWindow(window);
  return renderWithTheme(
    <RingingGround>
      <RingingColumn>
        <TaskShell
          mode={TASK_SHELL_MODE.TRIAL}
          tasks={[task]}
          onComplete={jest.fn()}
          onBack={jest.fn()}
        />
      </RingingColumn>
    </RingingGround>
  );
};

describe("a task's board", () => {
  afterEach(() => setWindow(PHONE));

  it.each(TOUCHED)("draws larger on an iPad: %s", async (_name, task, part) => {
    const heightIn = async (window: WindowSize) => {
      const view = await draw(task, window);
      const style = styleOf(screen.getAllByTestId(part, { includeHiddenElements: true })[0]);
      await view.unmount();
      return Number(style?.height ?? style?.minHeight);
    };
    const phone = await heightIn(PHONE);
    expect(phone).toBeGreaterThanOrEqual(44);
    expect(await heightIn(WINDOWS.ipad13)).toBeGreaterThan(phone * 1.3);
  });

  it("draws its count larger on an iPad", async () => {
    const sizeIn = async (window: WindowSize) => {
      const view = await draw({ id: WAKE_TASK_ID.TAP }, window);
      const style = styleOf(screen.getByTestId(BOARD_PART.TAP_COUNT));
      await view.unmount();
      return Number(style?.fontSize);
    };
    expect(await sizeIn(WINDOWS.ipad13)).toBeGreaterThan((await sizeIn(PHONE)) * 1.3);
  });
});

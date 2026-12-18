import { fireEvent, screen, userEvent } from "@testing-library/react-native";

import { SessionList, SESSION_LIST_PART } from "@/components/athkar/session/SessionList";
import { ATHKAR_TYPE, DEFAULT_ATHKAR_GROUP_ORDER } from "@/constants/Athkar";
import { renderWithTheme } from "@/test-helpers/theme";
import type { Athkar } from "@/types/athkar";
import { toSessionItems, type Counts } from "@/utils/athkarSession";

const mockRowReads = jest.fn();

// Each row reads its words once per render; the count is the rows drawn.
jest.mock("@/hooks/useDhikrText", () => {
  const actual = jest.requireActual<typeof import("@/hooks/useDhikrText")>("@/hooks/useDhikrText");
  return {
    useDhikrText: () => {
      mockRowReads();
      return actual.useDhikrText();
    },
  };
});
// The row reads the athkar store, which opens a database jest lacks.
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const TARGET = 33;
const ROWS = 5;

const DAILY: readonly Athkar[] = Array.from({ length: ROWS }, (_, i) => ({
  id: `${i}`,
  title: `Dhikr ${i + 1}`,
  text: `dhikr ${i + 1}`,
  count: TARGET,
  type: ATHKAR_TYPE.MORNING,
  order: i,
}));
const items = () => toSessionItems(DAILY, DEFAULT_ATHKAR_GROUP_ORDER);

const countsAt = (index: number, count: number): Counts => ({ [DAILY[index].id]: count });

describe("SessionList", () => {
  it("redraws only the counted row when a count beside the reader changes", async () => {
    const onJump = jest.fn();
    const measure = jest.fn();
    const previousJump = jest.fn();
    const { rerender } = await renderWithTheme(
      <SessionList
        items={items()}
        counts={countsAt(1, 1)}
        index={1}
        onJump={previousJump}
        onRowLayout={jest.fn()}
      />
    );
    mockRowReads.mockClear();

    await rerender(
      <SessionList
        items={items()}
        counts={countsAt(1, 2)}
        index={1}
        onJump={onJump}
        onRowLayout={measure}
      />
    );

    expect(mockRowReads).toHaveBeenCalledTimes(1);
    const row = screen.getAllByTestId(SESSION_LIST_PART.ROW)[3];
    await fireEvent(row, "layout", { nativeEvent: { layout: { y: 100 } } });
    expect(measure).toHaveBeenCalledWith(3, 100);
    await userEvent.press(row);
    expect(onJump).toHaveBeenCalledWith(3);
    expect(previousJump).not.toHaveBeenCalled();
  });

  it("jumps to the pressed row's place", async () => {
    const onJump = jest.fn();
    await renderWithTheme(
      <SessionList items={items()} counts={countsAt(0, 1)} index={0} onJump={onJump} />
    );

    await userEvent.press(screen.getAllByTestId(SESSION_LIST_PART.ROW)[3]);

    expect(onJump).toHaveBeenCalledWith(3);
  });
});

import { screen, userEvent } from "@testing-library/react-native";

import { SessionList, SESSION_LIST_PART } from "@/components/athkar/session/SessionList";
import { DEFAULT_ATHKAR_GROUP_ORDER } from "@/constants/Athkar";
import { renderWithTheme } from "@/test-helpers/theme";
import type { Counts, SessionItem } from "@/utils/athkarSession";
import { keyText } from "@/utils/athkarText";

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

const ITEMS: readonly SessionItem[] = Array.from({ length: ROWS }, (_, i) => ({
  id: `${i}`,
  target: TARGET,
  texts: [keyText(`dhikr ${i + 1}`)],
  itemsPerRound: 1,
  groupOrder: DEFAULT_ATHKAR_GROUP_ORDER,
}));

const countsAt = (index: number, count: number): Counts => ({ [ITEMS[index].id]: count });

describe("SessionList", () => {
  it("redraws only the counted row when a count beside the reader changes", async () => {
    const onJump = jest.fn();
    const { rerender } = await renderWithTheme(
      <SessionList items={ITEMS} counts={countsAt(1, 1)} index={1} onJump={onJump} />
    );
    mockRowReads.mockClear();

    await rerender(<SessionList items={ITEMS} counts={countsAt(1, 2)} index={1} onJump={onJump} />);

    expect(mockRowReads).toHaveBeenCalledTimes(1);
  });

  it("jumps to the pressed row's place", async () => {
    const onJump = jest.fn();
    await renderWithTheme(
      <SessionList items={ITEMS} counts={countsAt(0, 1)} index={0} onJump={onJump} />
    );

    await userEvent.press(screen.getAllByTestId(SESSION_LIST_PART.ROW)[3]);

    expect(onJump).toHaveBeenCalledWith(3);
  });
});

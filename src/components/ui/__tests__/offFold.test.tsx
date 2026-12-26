import { use } from "react";
import { Text } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { ListPanePair } from "@/components/ui/list-pane-pair";
import { OFF_FOLD_ID, OffFold } from "@/components/ui/off-fold";
import { PANE_PART } from "@/components/ui/pane-pair";
import { PANES } from "@/constants/Panes";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { styleOf } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";
import type { PaneLayout } from "@/utils/paneLayout";

const FRAME = 867;
// Halves of one width, with room left over at each outer edge.
const HALVES = { panes: PANES.TWO, lead: 30, start: 371, gap: 40, end: 371, onFold: true } as const;
// A fold too near an edge for two panes; the page keeps to its wider side.
const WIDER_SIDE = { panes: PANES.ONE, lead: 320, width: 547 } as const;
const WHOLE = { panes: PANES.ONE, lead: 0, width: FRAME } as const;

let mockLayout: PaneLayout = HALVES;
jest.mock("@/hooks/usePaneLayout", () => ({
  usePaneLayout: () => mockLayout,
  usePanes: () => ({ layout: mockLayout, width: 867 }),
}));

const drawOffFold = async (layout: PaneLayout) => {
  mockLayout = layout;
  await render(
    <OffFold>
      <Text>page</Text>
    </OffFold>,
    { wrapper: ThemeProvider }
  );
  return styleOf(screen.getByTestId(OFF_FOLD_ID));
};

const ROOM_ID = "room";
/** The side room a page's bars and sky would run across. */
const Room = () => <Text testID={ROOM_ID}>{JSON.stringify(use(SideTabsRoomContext))}</Text>;

const drawPair = async (layout: PaneLayout) => {
  mockLayout = layout;
  await render(<ListPanePair list={<Text>list</Text>} page={<Room />} />, {
    wrapper: ThemeProvider,
  });
  return styleOf(screen.getByTestId(PANE_PART.PAIR));
};

describe("a page of one column", () => {
  it("takes the place of a pair's end pane on a fold", async () => {
    expect(await drawOffFold(HALVES)).toMatchObject({ marginStart: 441, width: 371 });
  });

  it("keeps to the wider side of a fold near an edge", async () => {
    expect(await drawOffFold(WIDER_SIDE)).toMatchObject({ marginStart: 320, width: 547 });
  });

  it("stops before a fold near the far edge", async () => {
    const before = { panes: PANES.ONE, lead: 0, width: 547 } as const;
    expect(await drawOffFold(before)).toMatchObject({ marginStart: 0, width: 547 });
  });

  it("fills a window with no fold", async () => {
    expect((await drawOffFold(WHOLE))?.width).toBeUndefined();
  });
});

describe("a list beside its page", () => {
  it("keeps the gap on the fold, with the spare room outside", async () => {
    const pair = await drawPair(HALVES);
    expect(pair).toMatchObject({ paddingStart: 30, gap: 40, paddingEnd: 55 });
    expect(styleOf(screen.getByTestId(PANE_PART.START))).toMatchObject({ width: 371 });
    expect(styleOf(screen.getByTestId(PANE_PART.END))).toMatchObject({ width: 371 });
  });

  it("keeps the page alone to the wider side of a fold near an edge", async () => {
    expect(await drawPair(WIDER_SIDE)).toMatchObject({ paddingStart: 320, paddingEnd: 0 });
    expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
  });

  it.each([
    ["the outer room beside a fold", HALVES, { paddingStart: 0, paddingEnd: 55 }],
    ["both sides around a page alone", WIDER_SIDE, { paddingStart: 320, paddingEnd: 0 }],
    ["no room where no fold is reported", WHOLE, null],
  ])("tells the page's bars of %s", async (_name, layout, room) => {
    await drawPair(layout);
    expect(screen.getByTestId(ROOM_ID)).toHaveTextContent(JSON.stringify(room));
  });
});

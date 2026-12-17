import { Text } from "react-native";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { GRID_PART, Grid, columnsToFit } from "@/components/ui/grid";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

let mockReduced = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));

const hidden = { includeHiddenElements: true };
const items = () => screen.getAllByTestId(GRID_PART.ITEM, hidden);
const styleOf = (node: ReturnType<typeof items>[number]) =>
  Object.assign({}, ...[node.props.style].flat(Infinity));
// A cell's widest extent: a wide item's width, a column's cap.
const widthOf = (node: ReturnType<typeof items>[number]) => {
  const style = styleOf(node);
  return style.maxWidth ?? style.width;
};

const renderGrid = () =>
  renderWithTheme(
    <Grid columns={2} gap="$2">
      <Grid.Item key="a" wide>
        <Text>A</Text>
      </Grid.Item>
      {["b", "c", "d", "e"].map((key) => (
        <Grid.Item key={key}>
          <Text>{key}</Text>
        </Grid.Item>
      ))}
    </Grid>
  );
const layOut = (width: number) =>
  act(() =>
    fireEvent(screen.getByTestId(GRID_PART.ROOT, hidden), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 200 } },
    })
  );

describe("Grid", () => {
  beforeEach(() => {
    mockReduced = false;
  });

  // Every column equal, the $2 gap (8) taken out; a wide item fills the row.
  it("splits its width into equal columns and lets a wide item span them", async () => {
    await renderGrid();
    await layOut(358);

    expect(items().map(widthOf)).toEqual([358, 175, 175, 175, 175]);
  });

  // One parent for every item, so a reordered item glides to its new place.
  it("moves each item to a new place with a layout transition", async () => {
    await renderGrid();
    await layOut(358);

    items().forEach((item) => expect(item.props.layout).toBeDefined());
  });

  const ruled = () =>
    renderWithTheme(
      <Grid columns={({ width }) => (width > 300 ? 4 : 2)} gap="$2">
        {["a", "b", "c", "d"].map((key) => (
          <Grid.Item key={key}>
            <Text>{key}</Text>
          </Grid.Item>
        ))}
      </Grid>
    );

  // A rule needs the width: no cell is drawn at a guess and then moved.
  it("draws no cell until a rule has the measured width", async () => {
    await ruled();
    expect(screen.queryAllByTestId(GRID_PART.ITEM, hidden)).toHaveLength(0);

    await layOut(358);

    expect(items().map(widthOf)).toEqual([83.5, 83.5, 83.5, 83.5]);
  });

  it("moves items at once under reduced motion", async () => {
    mockReduced = true;
    await renderGrid();

    items().forEach((item) => expect(item.props.layout).toBeUndefined());
  });

  // One row while each cell keeps its room, else the most equal rows.
  it.each([
    [3, 320, 2],
    [3, 560, 3],
    [4, 560, 4],
    [4, 400, 2],
    [5, 560, 3],
    [5, 700, 5],
    [6, 560, 3],
    [6, 900, 6],
  ])("fits %i cells in %i points: %i columns", (count, width, expected) => {
    expect(columnsToFit(count, { width, gap: 8 }, 110)).toBe(expected);
  });
});

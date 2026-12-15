import { screen } from "@testing-library/react-native";

import { CLOCK_FIGURE_LOOK, ClockFigure } from "@/components/today/ClockFigure";
import { CLOCK_FIGURE_SIZE, type ClockFigureSize } from "@/constants/ClockFigure";
import { fontSizeOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import config from "../../../../tamagui.config";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const FIGURE = "5:05";
const PERIOD = "AM";
const SPOKEN = "five oh five in the morning";

const renderFigure = (size: ClockFigureSize, period = PERIOD, spoken?: string) =>
  renderWithTheme(<ClockFigure figure={FIGURE} period={period} size={size} spoken={spoken} />);

describe("ClockFigure", () => {
  it.each(Object.values(CLOCK_FIGURE_SIZE))("draws the %s size from its row", async (size) => {
    await renderFigure(size);

    expect(screen.getByText(FIGURE)).toHaveStyle({
      fontSize: fontSizeOf(CLOCK_FIGURE_LOOK[size].figure),
    });
    expect(screen.getByText(PERIOD)).toHaveStyle({
      fontSize: fontSizeOf(CLOCK_FIGURE_LOOK[size].period),
    });
  });

  // A 24-hour clock has no period, so nothing is drawn beside the figure.
  it("draws the figure alone when there is no period", async () => {
    await renderFigure(CLOCK_FIGURE_SIZE.CARD, "");

    expect(screen.getByText(FIGURE)).toBeTruthy();
    expect(screen.queryAllByText(/\S/).map((node) => node.props.children)).toEqual([FIGURE]);
  });

  it("quiets the sheet's period and inks a card's or a cell's like its figure", async () => {
    await renderFigure(CLOCK_FIGURE_SIZE.SHEET);
    expect(screen.getByText(PERIOD)).toHaveStyle({ color: config.themes.light.muted.val });

    await renderFigure(CLOCK_FIGURE_SIZE.CARD);
    expect(screen.getByText(PERIOD)).toHaveStyle({ color: config.themes.light.fg.val });

    await renderFigure(CLOCK_FIGURE_SIZE.CELL);
    expect(screen.getByText(PERIOD)).toHaveStyle({ color: config.themes.light.fg.val });
  });

  // The sheet reads the time as one stop; inside a card the card speaks.
  it("is one stop with the spoken time when given one", async () => {
    await renderFigure(CLOCK_FIGURE_SIZE.SHEET, PERIOD, SPOKEN);

    expect(screen.getByLabelText(SPOKEN)).toBeTruthy();
  });
});

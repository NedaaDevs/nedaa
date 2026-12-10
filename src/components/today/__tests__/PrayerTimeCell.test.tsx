import { screen } from "@testing-library/react-native";

import { CLOCK_FIGURE_LOOK } from "@/components/today/ClockFigure";
import { PRAYER_TIME_CELL_TEXT, PrayerTimeCell } from "@/components/today/PrayerTimeCell";
import { ROLE_RATIO, sizeValuesOf } from "@/components/ui/text/sizing";
import { PRAYER_TIME_CELL_SIZE, type PrayerTimeCellSize } from "@/constants/Prayer";
import { renderWithTheme } from "@/test-helpers/theme";
import { styleOf } from "@/test-helpers/text";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const NAME = "Fajr";
const TIME = "4:54";
const PERIOD = "AM";
const timeSize = (size: PrayerTimeCellSize) =>
  CLOCK_FIGURE_LOOK[PRAYER_TIME_CELL_TEXT[size].clock].figure;

const renderCell = (size?: PrayerTimeCellSize) =>
  renderWithTheme(<PrayerTimeCell name={NAME} figure={TIME} period={PERIOD} size={size} />);

describe("PrayerTimeCell", () => {
  it.each(Object.values(PRAYER_TIME_CELL_SIZE))(
    "draws the %s size from its table row",
    async (size) => {
      await renderCell(size);
      const row = PRAYER_TIME_CELL_TEXT[size];

      expect(styleOf(screen.getByText(NAME)).fontSize).toBe(sizeValuesOf(row.name).fontSize);
      expect(styleOf(screen.getByText(TIME)).fontSize).toBe(sizeValuesOf(timeSize(size)).fontSize);
    }
  );

  it("draws the regular size when none is asked for", async () => {
    await renderCell();
    const row = PRAYER_TIME_CELL_TEXT[PRAYER_TIME_CELL_SIZE.REGULAR];

    expect(styleOf(screen.getByText(NAME)).fontSize).toBe(sizeValuesOf(row.name).fontSize);
    expect(styleOf(screen.getByText(TIME)).fontSize).toBe(
      sizeValuesOf(timeSize(PRAYER_TIME_CELL_SIZE.REGULAR)).fontSize
    );
  });

  // Today's cards draw the figure and its AM/PM apart; a cell draws it the same.
  it("draws the period apart from the figure, in the figure's ink", async () => {
    await renderCell();

    expect(screen.getByText(PERIOD)).toHaveStyle({ color: styleOf(screen.getByText(TIME)).color });
  });

  it("draws the large time larger than the regular one", () => {
    const regular = timeSize(PRAYER_TIME_CELL_SIZE.REGULAR);
    const large = timeSize(PRAYER_TIME_CELL_SIZE.LARGE);

    expect(sizeValuesOf(large).fontSize).toBeGreaterThan(sizeValuesOf(regular).fontSize);
  });

  it.each(Object.values(PRAYER_TIME_CELL_SIZE))(
    "gives the %s size a line box that clears Arabic marks",
    async (size) => {
      await renderCell(size);
      const time = styleOf(screen.getByText(TIME));

      expect(time.lineHeight).toBeGreaterThanOrEqual(time.fontSize * ROLE_RATIO.display);
    }
  );
});

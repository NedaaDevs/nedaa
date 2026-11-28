import { screen } from "@testing-library/react-native";

import { PRAYER_TIME_CELL_TEXT, PrayerTimeCell } from "@/components/today/PrayerTimeCell";
import { ROLE_RATIO, sizeValuesOf } from "@/components/ui/text/sizing";
import { PRAYER_TIME_CELL_SIZE, type PrayerTimeCellSize } from "@/constants/Prayer";
import { renderWithTheme } from "@/test-helpers/theme";
import { styleOf } from "@/test-helpers/text";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const NAME = "Fajr";
const TIME = "04:54";

const renderCell = (size?: PrayerTimeCellSize) =>
  renderWithTheme(<PrayerTimeCell name={NAME} time={TIME} size={size} />);

describe("PrayerTimeCell", () => {
  it.each(Object.values(PRAYER_TIME_CELL_SIZE))(
    "draws the %s size from its table row",
    async (size) => {
      await renderCell(size);
      const row = PRAYER_TIME_CELL_TEXT[size];

      expect(styleOf(screen.getByText(NAME)).fontSize).toBe(sizeValuesOf(row.name).fontSize);
      expect(styleOf(screen.getByText(TIME)).fontSize).toBe(sizeValuesOf(row.time).fontSize);
    }
  );

  it("draws the regular size when none is asked for", async () => {
    await renderCell();
    const row = PRAYER_TIME_CELL_TEXT[PRAYER_TIME_CELL_SIZE.REGULAR];

    expect(styleOf(screen.getByText(NAME)).fontSize).toBe(sizeValuesOf(row.name).fontSize);
    expect(styleOf(screen.getByText(TIME)).fontSize).toBe(sizeValuesOf(row.time).fontSize);
  });

  it("draws the large time larger than the regular one", () => {
    const { time: regular } = PRAYER_TIME_CELL_TEXT[PRAYER_TIME_CELL_SIZE.REGULAR];
    const { time: large } = PRAYER_TIME_CELL_TEXT[PRAYER_TIME_CELL_SIZE.LARGE];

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

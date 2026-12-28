import { useEffect } from "react";
import { Text } from "react-native";
import { screen } from "@testing-library/react-native";

import PageTrack from "@/components/quran/engine/PageTrack";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

const drawn = jest.fn();
const Sheet = ({ unit }: { unit: number }) => {
  useEffect(() => drawn(unit), [unit]);
  return <Text>{`sheet ${unit}`}</Text>;
};

const track = (unit: number, jumped = false) => (
  <PageTrack
    unit={unit}
    jumped={jumped}
    total={604}
    width={400}
    extra={unit}
    gapColor="#FFFFFF"
    zoomed={false}
    onTurn={jest.fn()}>
    {(u) => <Sheet unit={u} />}
  </PageTrack>
);

beforeEach(() => drawn.mockClear());

describe("PageTrack", () => {
  it("slides to the next page on the sheets it has", async () => {
    const view = await renderWithTheme(track(10));
    drawn.mockClear();
    await view.rerender(track(11));
    expect(drawn).not.toHaveBeenCalledWith(11);
    expect(screen.getByText("sheet 11")).toBeOnTheScreen();
  });

  it.each([11, 300])("shows a jump's page at once on a fresh track: %i", async (page) => {
    const view = await renderWithTheme(track(10));
    drawn.mockClear();
    await view.rerender(track(page, true));
    expect(drawn).toHaveBeenCalledWith(page);
  });
});

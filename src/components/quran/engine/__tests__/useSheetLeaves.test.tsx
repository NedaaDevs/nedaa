import { Text } from "react-native";

import { SheetContext } from "@/components/quran/engine/PageTurnContext";
import { useSheetLeaves } from "@/components/quran/engine/useSheetLeaves";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const UNIT = 10;
const onLeave = jest.fn();
const Page = () => {
  useSheetLeaves(onLeave);
  return <Text>page</Text>;
};
// The pager's place, as the UI thread reads it.
const at = (position: number) => (
  <SheetContext value={{ unit: UNIT, position: { get: () => position } as never }}>
    <Page />
  </SheetContext>
);

beforeEach(() => onLeave.mockClear());

it("tells a page it left only once it has slid out of sight", async () => {
  const view = await renderWithTheme(at(UNIT));
  await view.rerender(at(UNIT + 0.5));
  await view.rerender(at(UNIT + 0.9));
  expect(onLeave).not.toHaveBeenCalled();
  await view.rerender(at(UNIT + 1));
  expect(onLeave).toHaveBeenCalledTimes(1);
});

it("tells a page that has yet to be in sight nothing", async () => {
  const view = await renderWithTheme(at(UNIT - 1));
  await view.rerender(at(UNIT - 0.5));
  expect(onLeave).not.toHaveBeenCalled();
});

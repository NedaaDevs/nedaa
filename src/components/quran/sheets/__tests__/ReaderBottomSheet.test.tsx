import { screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { getTokenValue } from "tamagui";

import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { QuranTheme } from "@/enums/quran";
import { ReaderSheetSize } from "@/enums/quranReader";
import { modalProps, sheetScrollerOf } from "@/test-helpers/bottomSheetMock";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));

const renderSheet = (size?: ReaderSheetSize) =>
  renderWithTheme(
    <ReaderBottomSheet onClose={jest.fn()} quranTheme={QuranTheme.NEDAA_LIGHT} size={size}>
      <Text>body</Text>
    </ReaderBottomSheet>
  );

const sheet = () => modalProps.mock.lastCall?.[0];
const inScroller = () => sheetScrollerOf(screen.getByText("body")) !== null;

describe("ReaderBottomSheet", () => {
  it("fits its content when no size is named", async () => {
    await renderSheet();
    expect(sheet()).toMatchObject({ enableDynamicSizing: true });
    expect(sheet()?.snapPoints).toBeUndefined();
    expect(sheet()?.topInset).toBeUndefined();
    expect(inScroller()).toBe(false);
  });

  it("stands tall at a fixed stop and leaves the scroll to its content", async () => {
    await renderSheet(ReaderSheetSize.TALL);
    expect(sheet()).toMatchObject({ snapPoints: ["85%"], enableDynamicSizing: false });
    expect(inScroller()).toBe(false);
  });

  it("fits its content up to the top inset, in its own scroller", async () => {
    await renderSheet(ReaderSheetSize.FIT_THEN_SCROLL);
    expect(sheet()).toMatchObject({
      enableDynamicSizing: true,
      topInset: getTokenValue("$5", "space"),
    });
    expect(sheet()?.snapPoints).toBeUndefined();
    expect(inScroller()).toBe(true);
  });
});

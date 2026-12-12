import { screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { BROWSE_INDEX_PART, BrowseIndex } from "@/app/quran-browse";
import { renderWithTheme } from "@/test-helpers/theme";

const SHEET_LIST = "sheet-list";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAllSurahs: async () => [],
    getJuzStartPages: async () => [],
    getHizbStartPages: async () => [],
    searchAyahs: async () => [],
  },
}));
// The sheet's own scroller, marked so a test can tell it from a plain one.
jest.mock("@gorhom/bottom-sheet", () => {
  const { View: MockView } = jest.requireActual("react-native");
  return {
    BottomSheetScrollView: ({
      testID,
      children,
      ...rest
    }: {
      testID: string;
      children: ReactNode;
    }) => (
      <MockView testID={testID} accessibilityHint={SHEET_LIST} {...rest}>
        {children}
      </MockView>
    ),
  };
});

const list = () => screen.getByTestId(BROWSE_INDEX_PART.LIST);

describe("BrowseIndex", () => {
  it("scrolls a plain list inset from the screen's edges on its own screen", async () => {
    await renderWithTheme(<BrowseIndex onNavigate={jest.fn()} />);

    expect(list().props.accessibilityHint).toBeUndefined();
    expect(list().props.contentContainerStyle).toMatchObject({ paddingHorizontal: 12 });
  });

  it("scrolls through the sheet and takes the sheet's inset inside one", async () => {
    await renderWithTheme(<BrowseIndex onNavigate={jest.fn()} inSheet />);

    expect(list().props.accessibilityHint).toBe(SHEET_LIST);
    expect(list().props.contentContainerStyle).toMatchObject({ paddingHorizontal: 0 });
  });
});

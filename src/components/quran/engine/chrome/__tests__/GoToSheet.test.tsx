import { fireEvent, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import GoToSheet from "@/components/quran/engine/chrome/GoToSheet";
import { QuranTheme } from "@/enums/quran";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ open, children }: { open?: boolean; children: ReactNode }) =>
    open === false ? null : children,
}));
jest.mock("@/app/quran-browse", () => {
  const { Pressable: MockPressable, Text: MockText } = jest.requireActual("react-native");
  return {
    BrowseIndex: ({ onNavigate }: { onNavigate: (page: number) => void }) => (
      <MockPressable accessibilityRole="button" onPress={() => onNavigate(282)}>
        <MockText>juz 15</MockText>
      </MockPressable>
    ),
  };
});

const renderSheet = (open: boolean, onJump = jest.fn(), onClose = jest.fn()) =>
  renderWithTheme(
    <GoToSheet open={open} quranTheme={QuranTheme.LIGHT} onJump={onJump} onClose={onClose} />
  );

describe("GoToSheet", () => {
  it("jumps to the chosen place's page and closes", async () => {
    const onJump = jest.fn();
    const onClose = jest.fn();
    await renderSheet(true, onJump, onClose);

    await fireEvent.press(screen.getByText("juz 15"));

    expect(onJump).toHaveBeenCalledWith(282);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("draws nothing while closed", async () => {
    await renderSheet(false);

    expect(screen.queryByText("juz 15")).toBeNull();
  });
});

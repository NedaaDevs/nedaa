import { screen } from "@testing-library/react-native";
import { Gesture } from "react-native-gesture-handler";

import AyahSubView from "@/components/quran/sheets/AyahSubView";
import { AyahSubViewKind, QuranTheme } from "@/enums/quran";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default
);

it("shows each tajweed rule's words on its card", async () => {
  await renderWithTheme(
    <AyahSubView
      kind={AyahSubViewKind.TAJWEED}
      surah={38}
      ayah={43}
      quranTheme={QuranTheme.LIGHT}
      group={null}
      tajweed={[
        { index: 6, hex: "#008409", words: ["مِّنَّا"] },
        { index: 5, hex: "#906B00" },
      ]}
      onBack={jest.fn()}
      onGoTo={jest.fn()}
      dragGesture={Gesture.Pan()}
    />
  );

  expect(screen.getAllByTestId("guide-entry-words")).toHaveLength(1);
  expect(screen.getByLabelText("مِّنَّا")).toBeOnTheScreen();
});

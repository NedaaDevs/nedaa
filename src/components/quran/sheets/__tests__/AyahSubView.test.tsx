import { screen, within } from "@testing-library/react-native";
import { Gesture } from "react-native-gesture-handler";

import AyahSubView from "@/components/quran/sheets/AyahSubView";
import { TAJWEED_GUIDE_ID } from "@/constants/tajweed";
import { AyahSubViewKind, QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { guideTextKey } from "@/types/guide";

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

  const words = screen.getByTestId("guide-entry-words");
  expect(words).toHaveProp("accessibilityLabel", "مِّنَّا");
  const card = within(words.parent!);
  const title = (id: string) => i18n.t(guideTextKey(id, "title"));
  expect(card.getByText(title(TAJWEED_GUIDE_ID.GHUNNAH))).toBeOnTheScreen();
  expect(card.queryByText(title(TAJWEED_GUIDE_ID.MADD_NORMAL))).toBeNull();
  expect(screen.getByText(title(TAJWEED_GUIDE_ID.MADD_NORMAL))).toBeOnTheScreen();
});

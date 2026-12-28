import { screen } from "@testing-library/react-native";

import { GuideEntryCard } from "@/components/quran/library/GuideEntryCard";
import { QURAN_TEXT_FONT } from "@/constants/Quran";
import { TAJWEED_GUIDE_ID } from "@/constants/tajweed";
import { AppLocale } from "@/enums/app";
import { renderWithTheme } from "@/test-helpers/theme";
import { GuideCategory } from "@/types/guide";

const COLORS = {
  text: "#111111",
  subtleText: "#222222",
  cardBg: "#ffffff",
  cardBorder: "#333333",
} as const;
const renderCard = (words?: string[]) =>
  renderWithTheme(
    <GuideEntryCard
      entry={{ id: TAJWEED_GUIDE_ID.GHUNNAH, category: GuideCategory.TAJWEED, color: "#008409" }}
      title="Ghunnah"
      body="A nasal sound."
      words={words}
      isArabic={false}
      isLatin
      colors={COLORS}
    />
  );

describe("GuideEntryCard words", () => {
  it("draws each word apart, in the Quran font", async () => {
    await renderCard(["مَّعَهُمۡ", "مِّنَّا"]);

    for (const word of ["مَّعَهُمۡ", "مِّنَّا"]) {
      expect(screen.getByText(word, { includeHiddenElements: true })).toHaveStyle({
        fontFamily: QURAN_TEXT_FONT,
        writingDirection: "rtl",
      });
    }
  });

  it("reads the words as one Arabic list, with a pause between them", async () => {
    await renderCard(["مَّعَهُمۡ", "مِّنَّا"]);

    expect(screen.getByLabelText("مَّعَهُمۡ، مِّنَّا")).toHaveProp(
      "accessibilityLanguage",
      AppLocale.AR
    );
  });

  it.each([[undefined], [[]]])("draws no list without words (%#)", async (words) => {
    await renderCard(words);

    expect(screen.getByText("A nasal sound.")).toBeOnTheScreen();
    expect(screen.queryByTestId("guide-entry-words")).toBeNull();
  });
});

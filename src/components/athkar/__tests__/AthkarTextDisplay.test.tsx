import { StyleSheet } from "react-native";
import { screen } from "@testing-library/react-native";

import AthkarTextDisplay from "@/components/athkar/AthkarTextDisplay";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize } from "@/enums/app";
import { TextScaleContext } from "@/hooks/useTextScale";
import "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { keyText } from "@/utils/athkarText";
import { hisnText } from "@/utils/dhikrParts";

jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

jest.mock("@/components/quran/QuranVerse", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  const QuranVerse = ({ verse }: { verse: { surah: number; from: number; to: number } }) => (
    <MockText>{`${verse.surah}:${verse.from}-${verse.to}`}</MockText>
  );
  return { __esModule: true, default: QuranVerse };
});

/** What the mock verse draws: its reference. */
const VERSE_REF = /^\d+:\d+-\d+$/;

/** A text key no locale holds, so it draws as written. */
const TEXT = "dhikr text";

const lineBoxAt = async (size: (typeof TextSize)[keyof typeof TextSize]) => {
  const view = await renderWithTheme(
    <TextScaleContext value={TEXT_SIZE_MULTIPLIERS[size]}>
      <AthkarTextDisplay text={keyText(TEXT)} size="heading" />
    </TextScaleContext>
  );
  const { fontSize, lineHeight } = StyleSheet.flatten(screen.getByText(TEXT).props.style);
  await view.unmount();
  return lineHeight / fontSize;
};

describe("AthkarTextDisplay", () => {
  it("keeps the line box in step with the letters at every text size", async () => {
    const atDefault = await lineBoxAt(TextSize.DEFAULT);
    for (const size of Object.values(TextSize)) {
      expect(await lineBoxAt(size)).toBeCloseTo(atDefault);
    }
  });

  it("draws a built-in verse by its reference, not its locale words", async () => {
    await renderWithTheme(<AthkarTextDisplay text={keyText("athkar.items.surahAlIkhlas")} />);
    expect(screen.getAllByText(VERSE_REF).map((node) => node.props.children)).toEqual(["112:1-4"]);
  });

  it("draws a Hisn al-Muslim verse by reference and the words around it as written", async () => {
    const row = {
      id: 71,
      arabicText: "﴿اللَّهُ لاَ إِلَهَ﴾ عَقِبَ كلِّ صَلاَةٍ.",
      translation: null,
    };
    await renderWithTheme(<AthkarTextDisplay text={hisnText(row)} />);
    expect(screen.getAllByText(VERSE_REF).map((node) => node.props.children)).toEqual([
      "2:255-255",
    ]);
    expect(screen.getByText("عَقِبَ كلِّ صَلاَةٍ.")).toBeTruthy();
    expect(screen.queryByText(/اللَّهُ لاَ إِلَهَ/)).toBeNull();
  });
});

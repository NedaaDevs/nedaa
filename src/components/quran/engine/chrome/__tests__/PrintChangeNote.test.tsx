import { screen, userEvent } from "@testing-library/react-native";

import PrintChangeNote from "@/components/quran/engine/chrome/PrintChangeNote";
import { NOTICE_CARD_PART } from "@/components/ui/notice-card";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

describe("PrintChangeNote", () => {
  it("says the pages changed and that the reader's marks stay on their ayahs", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    expect(screen.getByText(i18n.t("quran.note1405.title"))).toBeOnTheScreen();
    expect(screen.getByText(i18n.t("quran.note1405.body"))).toBeOnTheScreen();
  });

  it("is the app's notice card, read as one", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    expect(
      screen.getByTestId(NOTICE_CARD_PART.GLYPH, { includeHiddenElements: true })
    ).toBeOnTheScreen();
    expect(screen.getByTestId(NOTICE_CARD_PART.TEXT)).toHaveAccessibleName(
      new RegExp(i18n.t("quran.note1405.body").slice(0, 20))
    );
  });

  it("goes away on OK", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<PrintChangeNote onClose={onClose} />);
    await userEvent.press(screen.getByRole("button", { name: i18n.t("common.ok") }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

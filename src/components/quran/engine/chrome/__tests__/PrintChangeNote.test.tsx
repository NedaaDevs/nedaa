import { screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { getTokenValue } from "tamagui";

import PrintChangeNote from "@/components/quran/engine/chrome/PrintChangeNote";
import { NOTICE_CARD_PART } from "@/components/ui/notice-card";
import { NEDAA_LIGHT } from "@/constants/Palette";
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

  it("sits on the raised surface, so the page's words never show through", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    const frame = screen.getByTestId(NOTICE_CARD_PART.FRAME);
    expect(StyleSheet.flatten(frame.props.style)).toMatchObject({
      backgroundColor: NEDAA_LIGHT.raised.hex,
    });
  });

  it("gives OK a full touch target, however short its word", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    const ok = screen.getByRole("button", { name: i18n.t("common.ok") });
    const target = getTokenValue("$target", "size");
    expect(StyleSheet.flatten(ok.props.style)).toMatchObject({
      minWidth: target,
      minHeight: target,
    });
  });

  it("goes away on OK", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<PrintChangeNote onClose={onClose} />);
    await userEvent.press(screen.getByRole("button", { name: i18n.t("common.ok") }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

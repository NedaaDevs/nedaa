import { screen } from "@testing-library/react-native";

import { ReciterLine } from "@/components/quran/listen/ReciterLine";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

const t = i18n.t.bind(i18n);
const NAME = "Mahmoud Khalil Al-Husary";
const STYLE = t("quran.listen.style.mujawwad");
const LABEL = t("quran.listen.reciterLabel");

describe("ReciterLine", () => {
  it("keeps the style off the name's line, and lets a long name wrap", async () => {
    await renderWithTheme(<ReciterLine name={NAME} style={STYLE} onChange={jest.fn()} />);

    expect(screen.getByText(NAME).props.numberOfLines).not.toBe(1);
    expect(screen.getByText(`${LABEL} · ${STYLE}`)).toBeOnTheScreen();
    expect(
      screen.getByRole("button", {
        name: t("a11y.quran.listen.reciterControl", { name: NAME, style: STYLE }),
      })
    ).toBeOnTheScreen();
  });

  it("names the control alone while the recitation is read", async () => {
    await renderWithTheme(<ReciterLine name={null} style={null} onChange={jest.fn()} />);

    expect(screen.getByText(LABEL)).toBeOnTheScreen();
  });
});

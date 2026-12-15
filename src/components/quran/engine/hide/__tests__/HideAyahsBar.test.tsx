import { screen, userEvent } from "@testing-library/react-native";

import HideAyahsBar, { HIDE_AYAHS_BAR } from "@/components/quran/engine/hide/HideAyahsBar";
import i18n from "@/localization/i18n";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";

const handlers = () => ({ onNextWord: jest.fn(), onNextAyah: jest.fn(), onShowAll: jest.fn() });

describe("HideAyahsBar", () => {
  it("offers Next word, Next ayah, then Show all", async () => {
    await renderWithTheme(<HideAyahsBar {...handlers()} />);

    expect(screen.getAllByRole("button").map((button) => button.props.accessibilityLabel)).toEqual([
      i18n.t("quran.hideAyahs.nextWord"),
      i18n.t("quran.hideAyahs.nextAyah"),
      i18n.t("quran.hideAyahs.showAll"),
    ]);
    expect(screen.getByTestId(HIDE_AYAHS_BAR)).toBeOnTheScreen();
  });

  it("runs each action on a press", async () => {
    const given = handlers();
    await renderWithTheme(<HideAyahsBar {...given} />);
    const user = userEvent.setup();

    await user.press(screen.getByRole("button", { name: i18n.t("quran.hideAyahs.nextWord") }));
    await user.press(screen.getByRole("button", { name: i18n.t("quran.hideAyahs.nextAyah") }));
    await user.press(screen.getByRole("button", { name: i18n.t("quran.hideAyahs.showAll") }));

    expect(given.onNextWord).toHaveBeenCalledTimes(1);
    expect(given.onNextAyah).toHaveBeenCalledTimes(1);
    expect(given.onShowAll).toHaveBeenCalledTimes(1);
  });

  it("gives each action a named 44 pt target", async () => {
    await renderWithTheme(<HideAyahsBar {...handlers()} />);

    expect(controlProblems()).toEqual([]);
  });
});

import { screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { getTokenValue } from "tamagui";

import HideAyahsBar, { HIDE_AYAHS_BAR } from "@/components/quran/engine/hide/HideAyahsBar";
import { HidePillBoxContext, type HidePillBox } from "@/components/quran/engine/hide/pillHeight";
import i18n from "@/localization/i18n";
import { DISABLED_OPACITY } from "@/components/ui/button/intents";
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

  it("turns its steps off once every word in view shows, and keeps Show all", async () => {
    const given = handlers();
    await renderWithTheme(<HideAyahsBar {...given} shownHere />);
    const user = userEvent.setup();
    const nextWord = screen.getByRole("button", { name: i18n.t("quran.hideAyahs.nextWord") });
    const nextAyah = screen.getByRole("button", { name: i18n.t("quran.hideAyahs.nextAyah") });
    const showAll = screen.getByRole("button", { name: i18n.t("quran.hideAyahs.showAll") });

    expect(nextWord).toBeDisabled();
    expect(nextAyah).toBeDisabled();
    expect(showAll).toBeEnabled();
    await user.press(nextWord);
    await user.press(nextAyah);
    await user.press(showAll);

    expect(given.onNextWord).not.toHaveBeenCalled();
    expect(given.onNextAyah).not.toHaveBeenCalled();
    expect(given.onShowAll).toHaveBeenCalledTimes(1);
  });

  describe("in the pill", () => {
    const DRAWN = 30;
    const BOX: HidePillBox = { drawn: DRAWN, above: 0, height: 44 };
    const inPill = (given = handlers(), box = BOX) =>
      renderWithTheme(
        <HidePillBoxContext value={box}>
          <HideAyahsBar {...given} />
        </HidePillBoxContext>
      );
    const styleOf = (name: string) =>
      StyleSheet.flatten(screen.getByRole("button", { name }).props.style);
    const labels = [
      i18n.t("quran.hideAyahs.nextWord"),
      i18n.t("quran.hideAyahs.nextAyah"),
      i18n.t("quran.hideAyahs.showAll"),
    ];

    it("keeps the order and runs each action", async () => {
      const given = handlers();
      await inPill(given);
      const user = userEvent.setup();
      expect(screen.getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual(labels);

      for (const name of labels) await user.press(screen.getByRole("button", { name }));
      expect(given.onNextWord).toHaveBeenCalledTimes(1);
      expect(given.onNextAyah).toHaveBeenCalledTimes(1);
      expect(given.onShowAll).toHaveBeenCalledTimes(1);
    });

    it("grows each touch box down from the pill's top edge, never above it", async () => {
      await inPill();
      const inset = getTokenValue("$tight", "space");
      for (const name of labels) {
        const box = styleOf(name);
        expect(box.height).toBe(getTokenValue("$target", "size"));
        expect(box.paddingTop).toBe(inset);
        expect(box.marginTop ?? 0).toBe(0);
        expect(screen.getByRole("button", { name }).props.hitSlop).toBeUndefined();
        const [inner] = screen.getByRole("button", { name }).children;
        const face = StyleSheet.flatten(typeof inner === "string" ? null : inner.props.style);
        expect(face.height).toBe(DRAWN - 2 * inset);
      }
      expect(controlProblems()).toEqual([]);
    });

    it("takes the pill's touch box, its face kept on the drawn pill", async () => {
      await inPill(handlers(), { drawn: 28, above: 3, height: 41 });
      const inset = getTokenValue("$tight", "space");
      for (const name of labels) {
        // A box cut short at the frame's foot keeps the button inside it.
        expect(styleOf(name)).toMatchObject({ height: 41, minHeight: 41, paddingTop: 3 + inset });
        const [inner] = screen.getByRole("button", { name }).children;
        const face = StyleSheet.flatten(typeof inner === "string" ? null : inner.props.style);
        expect(face.height).toBe(28 - 2 * inset);
      }
    });

    it("dims the steps at the disabled contrast once every word shows", async () => {
      await renderWithTheme(
        <HidePillBoxContext value={BOX}>
          <HideAyahsBar {...handlers()} shownHere />
        </HidePillBoxContext>
      );
      for (const name of labels.slice(0, 2)) {
        expect(screen.getByRole("button", { name })).toBeDisabled();
        expect(styleOf(name).opacity).toBe(DISABLED_OPACITY);
      }
      expect(screen.getByRole("button", { name: labels[2] })).toBeEnabled();
    });
  });
});

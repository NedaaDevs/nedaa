import { screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import ReturnPill, { RETURN_ICON } from "@/components/quran/engine/chrome/ReturnPill";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

const LABEL = i18n.t("quran.goto.backToRecitation");
const TARGET_PT = 44;

const renderPill = async (onPress = jest.fn()) => {
  await renderWithTheme(
    <ReturnPill label={LABEL} icon={RETURN_ICON.RECITATION} onPress={onPress} />
  );
  return onPress;
};

describe("ReturnPill", () => {
  it("is one button named by its words, which a press takes", async () => {
    const onPress = await renderPill();
    const pill = screen.getByRole("button", { name: LABEL });
    expect(screen.getByText(LABEL)).toBeOnTheScreen();
    await userEvent.press(pill);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("stands at least a finger's height", async () => {
    await renderPill();
    const style = StyleSheet.flatten(screen.getByRole("button", { name: LABEL }).props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(TARGET_PT);
  });
});

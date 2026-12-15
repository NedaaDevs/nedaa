import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import Chip from "@/components/quran/sheets/Chip";
import { getTokenValue } from "tamagui";
import { renderWithTheme } from "@/test-helpers/theme";

const draw = (target?: number) =>
  renderWithTheme(
    <Chip
      color="#C08A2E"
      on={false}
      ink="#1A1A1A"
      label="Amber"
      onPress={jest.fn()}
      target={target}
    />
  );

describe("Chip", () => {
  it("keeps its 36 pt box and slop when no target is asked for", async () => {
    await draw();
    const chip = screen.getByRole("button", { name: "Amber" });

    expect(chip).toHaveStyle({
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
    });
    expect(chip.props.hitSlop).toBe(6);
  });

  it("takes the box it is given, the floor high, and draws the same swatch in it", async () => {
    await draw(41);
    const chip = screen.getByRole("button", { name: "Amber" });
    const box = StyleSheet.flatten(chip.props.style);

    expect(box).toMatchObject({ width: 41, height: getTokenValue("$target", "size") });
    expect(box.margin ?? 0).toBe(0);
    expect(box.marginHorizontal ?? 0).toBe(0);
    expect(chip.props.hitSlop).toBeUndefined();
    const [inner] = chip.children;
    const ring = StyleSheet.flatten(typeof inner === "string" ? null : inner.props.style);
    expect(ring).toMatchObject({ width: 34, height: 34 });
  });
});

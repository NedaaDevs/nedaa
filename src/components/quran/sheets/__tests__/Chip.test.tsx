import { screen } from "@testing-library/react-native";

import Chip from "@/components/quran/sheets/Chip";
import { touchBox } from "@/components/ui/pressable/touchPad";
import { renderWithTheme } from "@/test-helpers/theme";

const draw = (target?: boolean) =>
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

  it("grows to the touch floor on a target, keeping its 36 pt footprint", async () => {
    await draw(true);
    const chip = screen.getByRole("button", { name: "Amber" });

    expect(chip).toHaveStyle(touchBox(36));
    expect(chip.props.hitSlop).toBeUndefined();
  });
});

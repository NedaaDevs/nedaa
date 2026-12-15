import { screen } from "@testing-library/react-native";
import { Text } from "react-native";

import EngineBoundary from "@/components/quran/engine/EngineBoundary";
import { renderWithTheme } from "@/test-helpers/theme";

const Failing = (): never => {
  throw new Error("engine failed to draw");
};

describe("EngineBoundary", () => {
  it("shows the new reader while it draws", async () => {
    await renderWithTheme(
      <EngineBoundary fallback={<Text>classic</Text>}>
        <Text>engine</Text>
      </EngineBoundary>
    );
    expect(screen.getByText("engine")).toBeOnTheScreen();
    expect(screen.queryByText("classic")).toBeNull();
  });

  it("shows the Classic reader in its place when it fails to draw", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
    await renderWithTheme(
      <EngineBoundary fallback={<Text>classic</Text>}>
        <Failing />
      </EngineBoundary>
    );
    expect(screen.getByText("classic")).toBeOnTheScreen();
    quiet.mockRestore();
  });
});

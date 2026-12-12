import { screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

import EnginePaperFrame from "@/components/quran/engine/EnginePaperFrame";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { renderWithTheme } from "@/test-helpers/theme";

const TOP = 24;
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 20, left: 0, right: 0 }),
}));

const frameIn = async (under: number | null) => {
  await renderWithTheme(
    <UnderStatusBarContext value={under}>
      <EnginePaperFrame color="#14171C">
        <Text>page</Text>
      </EnginePaperFrame>
    </UnderStatusBarContext>
  );
  return StyleSheet.flatten(screen.getByTestId("engine-paper-frame").props.style);
};

describe("EnginePaperFrame", () => {
  it("reaches back over a padded screen edge so the paper meets the top", async () => {
    const style = await frameIn(null);
    expect(style.marginTop).toBe(-TOP);
    expect(style.paddingTop).toBe(TOP);
    expect(style.backgroundColor).toBe("#14171C");
  });

  it("starts at the top of a screen already drawn under the status bar", async () => {
    const style = await frameIn(TOP);
    expect(style.marginTop ?? 0).toBe(0);
    expect(style.paddingTop).toBe(TOP);
  });
});

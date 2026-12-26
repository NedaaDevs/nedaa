import { screen, userEvent } from "@testing-library/react-native";

import { DaySimulator } from "@/components/today/DaySimulator";
import { DebugMenu } from "@/components/today/DebugMenu";
import { DAY_RUN_DEBUG_LABEL, DAY_RUN_KIND } from "@/constants/DayRun";
import { DEBUG_COPY, DEBUG_SCREEN } from "@/constants/DebugScreens";
import { useDebugModeStore } from "@/stores/debugMode";
import { renderWithTheme } from "@/test-helpers/theme";

const renderMenu = () =>
  renderWithTheme(
    <DaySimulator kind={DAY_RUN_KIND.DEBUG}>
      <DebugMenu bottom={0} />
    </DaySimulator>
  );

const menuButton = () => screen.queryByRole("button", { name: DEBUG_COPY.TODAY_MENU });
const runButton = () => screen.queryByRole("button", { name: DAY_RUN_DEBUG_LABEL });

describe("DebugMenu", () => {
  afterEach(() => useDebugModeStore.setState({ isEnabled: false }));

  it("draws nothing with debug mode off", async () => {
    await renderMenu();

    expect(menuButton()).toBeNull();
  });

  it("keeps its options closed until the button is pressed", async () => {
    useDebugModeStore.setState({ isEnabled: true });
    await renderMenu();

    expect(runButton()).toBeNull();
    expect(menuButton()?.props.accessibilityState).toMatchObject({ expanded: false });

    await userEvent.press(screen.getByRole("button", { name: DEBUG_COPY.TODAY_MENU }));

    expect(runButton()).not.toBeNull();
    for (const { label } of Object.values(DEBUG_SCREEN)) {
      expect(screen.getByRole("button", { name: label })).toBeOnTheScreen();
    }
    expect(menuButton()?.props.accessibilityState).toMatchObject({ expanded: true });
  });
});

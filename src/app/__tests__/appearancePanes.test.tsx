// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import AppearanceScreen from "@/app/settings/theme";
import { act, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { PANE_PART } from "@/components/ui/pane-pair";
import { SKY_HERO_ID } from "@/components/ui/sky-preview";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PHASE } from "@/constants/Phase";
import { PhaseContext } from "@/contexts/PhaseContext";
import { AppDirection, AppLocale, AppMode, TextSize } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { PANE_PLACEMENT, panePlacement } from "@/test-helpers/panePlacement";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));

/** Phone, fold emulator upright (too narrow), then the windows where two panes fit. */
const ONE_PANE = [WINDOWS.phone, WINDOWS.foldEmulator] as const;
const TWO_PANES = [
  { width: WINDOWS.foldEmulator.height, height: WINDOWS.foldEmulator.width },
  { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width },
  { width: WINDOWS.ipad11.height, height: WINDOWS.ipad11.width },
] as const;

const renderAppearance = (direction: AppDirection) =>
  renderRouter(
    {
      [BACK_DESTINATION.SETTINGS_THEME.route]: () => (
        <PhaseContext value={PHASE.ASR}>
          <AppearanceScreen />
        </PhaseContext>
      ),
    },
    {
      initialUrl: BACK_DESTINATION.SETTINGS_THEME.href as string,
      wrapper: ({ children }) => (
        <ThemeProvider isRTL={direction === AppDirection.RTL}>{children}</ThemeProvider>
      ),
    }
  );

const radios = () => screen.getAllByRole("radio");

beforeEach(() => {
  useAppStore.setState({ locale: AppLocale.EN, mode: AppMode.ADAPTIVE });
  usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
});
afterEach(() => setWindow(PHONE));

describe.each([AppDirection.LTR, AppDirection.RTL])("Appearance, %s", (direction) => {
  it.each(ONE_PANE)("keeps the page as one column on a window $width wide", async (window) => {
    await setWindow(window);
    await renderAppearance(direction);

    expect(await panePlacement(window.width, direction)).toBe(PANE_PLACEMENT.STACKED);
    // The sky preview sits above the choices, as before.
    const order: string[] = [];
    const walk = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      const { props, children } = node as { props?: Record<string, unknown>; children?: unknown };
      if (props?.testID === SKY_HERO_ID) order.push("hero");
      if (props?.accessibilityRole === "radio" && !order.includes("radio")) order.push("radio");
      (Array.isArray(children) ? children : [children]).forEach(walk);
    };
    walk(screen.toJSON());
    expect(order).toEqual(["hero", "radio"]);
    expect(within(screen.getByTestId(PANE_PART.START)).getAllByRole("radio")).toHaveLength(4);
    expect(within(screen.getByTestId(PANE_PART.START)).getByTestId(SKY_HERO_ID)).toBeOnTheScreen();
  });

  it.each(TWO_PANES)(
    "puts the choices first and the result beside them on a window $width wide",
    async (window) => {
      await setWindow(window);
      await renderAppearance(direction);

      expect(await panePlacement(window.width, direction)).toBe(PANE_PLACEMENT.BESIDE);
      const start = within(screen.getByTestId(PANE_PART.START));
      const end = within(screen.getByTestId(PANE_PART.END));
      expect(start.getAllByRole("radio")).toHaveLength(4);
      expect(start.queryByTestId(SKY_HERO_ID)).toBeNull();
      expect(end.getByTestId(SKY_HERO_ID)).toBeOnTheScreen();
      expect(end.queryByRole("radio")).toBeNull();
    }
  );
});

describe("Appearance across widths", () => {
  it("keeps the choices as the largest text folds the panes to one", async () => {
    const window = TWO_PANES[1];
    await setWindow(window);
    await renderAppearance(AppDirection.LTR);
    const first = radios()[0];
    expect(await panePlacement(window.width, AppDirection.LTR)).toBe(PANE_PLACEMENT.BESIDE);

    await act(() => usePreferencesStore.setState({ textSize: TextSize.MAX }));

    expect(await panePlacement(window.width, AppDirection.LTR)).toBe(PANE_PLACEMENT.STACKED);
    expect(radios()[0]).toBe(first);
    expect(screen.getAllByTestId(SKY_HERO_ID)).toHaveLength(1);
  });
});

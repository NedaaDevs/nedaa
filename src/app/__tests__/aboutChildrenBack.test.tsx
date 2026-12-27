// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screens must bind to the mock below, not to its empty one.
import AcknowledgementsScreen from "@/app/settings/acknowledgements";
import BackgroundDebugScreen from "@/app/settings/background-debug";
import DiagnosticsDebugScreen from "@/app/settings/diagnostics-debug";
import HelpScreen from "@/app/settings/help";
import PrivacyScreen from "@/app/settings/privacy";
import QuranAudioDebugScreen from "@/app/settings/quran-audio-debug";
import FeedbackPromptsDebugScreen from "@/app/settings/feedback-prompts-debug";
import WidgetsDebugScreen from "@/app/settings/widgets-debug";
import type { ComponentType } from "react";
import { renderRouter, screen } from "expo-router/testing-library";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { DEBUG_SCREEN, type DebugScreen } from "@/constants/DebugScreens";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useDebugModeStore } from "@/stores/debugMode";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
// Debug screens reach native players and the prayer database at import; the header is
// what is tested here.
jest.mock("@/tasks/backgroundRefresh", () => ({ BACKGROUND_REFRESH_TASK: "background-refresh" }));
jest.mock("@/services/audio/audioEngine", () =>
  jest.requireActual("@/test-helpers/audioEngineFake")
);
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({ quranAudioPlayer: {} }));
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => false }));

type Destination = { route: string; href: unknown };

const DEBUG_SCREENS: Record<DebugScreen["route"], ComponentType> = {
  [DEBUG_SCREEN.BACKGROUND.route]: BackgroundDebugScreen,
  [DEBUG_SCREEN.QURAN_AUDIO.route]: QuranAudioDebugScreen,
  [DEBUG_SCREEN.DIAGNOSTICS.route]: DiagnosticsDebugScreen,
  [DEBUG_SCREEN.WIDGETS.route]: WidgetsDebugScreen,
  [DEBUG_SCREEN.FEEDBACK_PROMPTS.route]: FeedbackPromptsDebugScreen,
};

const CHILDREN: readonly [Destination, ComponentType][] = [
  [BACK_DESTINATION.SETTINGS_HELP, HelpScreen],
  [BACK_DESTINATION.SETTINGS_ACKNOWLEDGEMENTS, AcknowledgementsScreen],
  [BACK_DESTINATION.SETTINGS_PRIVACY, PrivacyScreen],
  ...Object.values(DEBUG_SCREEN).map(
    (entry) => [entry, DEBUG_SCREENS[entry.route]] as [Destination, ComponentType]
  ),
];

const renderCold = ({ route, href }: Destination, Screen: ComponentType) =>
  renderRouter(
    { [route]: () => <Screen /> },
    {
      initialUrl: href as string,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const backToAbout = () =>
  screen.getByRole("button", {
    name: i18n.t("a11y.backTo", { screen: i18n.t("settings.about.title") }),
  });

beforeEach(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  // The prompts console opens only with debug mode on.
  useDebugModeStore.setState({ isEnabled: true });
});

// Opened cold, as from a link, a screen About lists goes back to About.
describe.each(CHILDREN)("$route opened with nothing behind", (destination, Screen) => {
  it("goes back to About", async () => {
    await renderCold(destination, Screen);

    expect(backToAbout()).toBeTruthy();
  });
});

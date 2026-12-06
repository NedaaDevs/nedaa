// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import AthanPlaybackSettings from "@/app/settings/athanPlayback";
import { renderRouter, screen } from "expo-router/testing-library";

import { AppLocale } from "@/enums/app";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { SKY_PART } from "@/components/ui/sky-background";
import i18n from "@/localization/i18n";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const renderScreen = () =>
  renderRouter(
    { [BACK_DESTINATION.SETTINGS_ATHAN_PLAYBACK.route]: () => <AthanPlaybackSettings /> },
    {
      initialUrl: BACK_DESTINATION.SETTINGS_ATHAN_PLAYBACK.href,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

jest.mock("@/components/ui/screen-header", () => ({ ScreenHeader: () => null }));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));
jest.mock("@/hooks/useNotificationSettings", () => ({
  useNotificationSettings: () => ({
    fullAthanPlayback: false,
    athanAudioStream: undefined,
    updateFullAthanPlayback: jest.fn(),
    updateAthanAudioStream: jest.fn(),
    fullIqamaPlayback: false,
    iqamaAudioStream: undefined,
    updateFullIqamaPlayback: jest.fn(),
    updateIqamaAudioStream: jest.fn(),
  }),
}));

const t = i18n.t.bind(i18n);

describe("Athan playback", () => {
  beforeAll(() => i18n.changeLanguage(AppLocale.EN));

  it("draws the sky under the screen", async () => {
    await renderScreen();

    const sky = screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true });
    expect(sky).toHaveLength(1);
  });

  it("says where the custom sounds button goes", async () => {
    await renderScreen();

    expect(screen.getByRole("button", { name: t("notification.customSound.manage") })).toHaveProp(
      "accessibilityHint",
      t("a11y.opens", { name: t("notification.customSound.title") })
    );
  });
});

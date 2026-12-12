// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import WidgetSettings from "@/app/settings/widgets";
import { Platform } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { AppLocale, PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

let mockAppLanguage = false;

jest.mock("expo-widgets", () => ({
  isPinningSupported: () => true,
  pinWidget: jest.fn().mockResolvedValue(true),
  isBatteryOptimizationDisabled: () => true,
  requestDisableBatteryOptimization: jest.fn(),
  isPersistentNotificationEnabled: () => false,
  setPersistentNotificationEnabled: jest.fn().mockResolvedValue(true),
  isShowTimerEnabled: () => true,
  setShowTimerEnabled: jest.fn().mockResolvedValue(true),
  isAppLanguageEnabled: () => mockAppLanguage,
  setAppLanguageEnabled: jest.fn((enabled: boolean) => {
    mockAppLanguage = enabled;
    return Promise.resolve(true);
  }),
  getWidgetLastRenderedAt: () => 0,
  getPlacedWidgetCount: () => 0,
  isWidgetsModuleAvailable: () => true,
  refreshAllWidgets: jest.fn().mockResolvedValue(undefined),
}));

const ROUTE = "/settings/widgets";

const renderWidgets = () =>
  renderRouter(
    { [ROUTE]: () => <WidgetSettings /> },
    {
      initialUrl: ROUTE,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const note = () => screen.queryByText(i18n.t("settings.widgets.appLanguageTimerNote"));

beforeEach(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  mockAppLanguage = false;
});

// The timer note is true only while widgets use the app's language.
describe("the app-language switch's timer note", () => {
  it("shows while the switch is on", async () => {
    mockAppLanguage = true;
    await renderWidgets();

    expect(note()).toBeTruthy();
  });

  it("is absent while the switch is off", async () => {
    await renderWidgets();

    expect(note()).toBeNull();
  });

  it("follows the switch as it turns on and off", async () => {
    await renderWidgets();
    // AndroidSwitch is a host the role query skips, and a switch takes a value
    // change rather than a press, so it is found by name and flipped directly.
    const toggle = screen.getByLabelText(i18n.t("settings.widgets.appLanguage"));
    const flip = (value: boolean) => act(async () => fireEvent(toggle, "valueChange", value));

    await flip(true);
    expect(note()).toBeTruthy();

    await flip(false);
    expect(note()).toBeNull();
  });

  it("is absent on iOS, where the switch is not offered", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    mockAppLanguage = true;
    await renderWidgets();

    expect(note()).toBeNull();
  });
});

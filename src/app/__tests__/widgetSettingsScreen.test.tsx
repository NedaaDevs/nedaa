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
let mockShowTimer = true;
let mockPhoneColoursSupported = true;
const mockSetPhoneColours = jest.fn((_enabled: boolean) => Promise.resolve(true));

jest.mock("expo-widgets", () => ({
  isPinningSupported: () => true,
  pinWidget: jest.fn().mockResolvedValue(true),
  isBatteryOptimizationDisabled: () => true,
  requestDisableBatteryOptimization: jest.fn(),
  isPersistentNotificationEnabled: () => false,
  setPersistentNotificationEnabled: jest.fn().mockResolvedValue(true),
  isShowTimerEnabled: () => mockShowTimer,
  setShowTimerEnabled: jest.fn().mockResolvedValue(true),
  isAppLanguageEnabled: () => mockAppLanguage,
  setAppLanguageEnabled: jest.fn((enabled: boolean) => {
    mockAppLanguage = enabled;
    return Promise.resolve(true);
  }),
  isPhoneColoursSupported: () => mockPhoneColoursSupported,
  isPhoneColoursEnabled: () => false,
  setPhoneColoursEnabled: (enabled: boolean) => mockSetPhoneColours(enabled),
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
  mockShowTimer = true;
  mockPhoneColoursSupported = true;
  mockSetPhoneColours.mockClear();
});

// The note explains the timer, so it shows only with Show Timer on and the
// widgets in the app's language.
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

  it("is absent while Show Timer is off, with no timer to explain", async () => {
    mockAppLanguage = true;
    mockShowTimer = false;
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

    expect(screen.queryByLabelText(i18n.t("settings.widgets.appLanguage"))).toBeNull();
    expect(note()).toBeNull();
  });
});

// Dynamic colours exist from Android 12, so the look switch shows only where they do.
describe("the phone's-colours switch", () => {
  const toggle = () => screen.queryByLabelText(i18n.t("settings.widgets.phoneColours"));

  it("stores the choice when turned on", async () => {
    await renderWidgets();

    const phoneColours = screen.getByLabelText(i18n.t("settings.widgets.phoneColours"));
    await act(async () => fireEvent(phoneColours, "valueChange", true));

    expect(mockSetPhoneColours).toHaveBeenCalledWith(true);
  });

  it("is absent on a phone without dynamic colours", async () => {
    mockPhoneColoursSupported = false;
    await renderWidgets();

    expect(toggle()).toBeNull();
  });
});

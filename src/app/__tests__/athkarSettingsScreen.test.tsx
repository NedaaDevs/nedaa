// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import AthkarSettings from "@/app/settings/athkar";
import { userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { type HostElement } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
// The real stores open SQLite and reach the notification scheduler.
jest.mock("@/stores/notification", () => ({
  useNotificationStore: () => ({
    morningNotification: { enabled: true, hour: 6, minute: 0 },
    eveningNotification: { enabled: true, hour: 17, minute: 30 },
    updateAthkarNotificationSetting: jest.fn(),
  }),
}));
jest.mock("@/components/athkar/looks/LookRow", () => ({ LookRow: () => null }));
jest.mock("@/components/ui/hold-to-confirm/Fill", () => ({ Fill: () => null }));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));

const t = i18n.t.bind(i18n);
const ROUTE = { route: "settings/athkar", href: "/settings/athkar" } as const;

/** The nearest host element that blocks what is behind it, from `node` up. */
const modalAbove = (node: HostElement) => {
  let current: HostElement | null = node;
  while (current && !current.props.accessibilityViewIsModal) current = current.parent;
  return current;
};

const insideScrollView = (node: HostElement) => {
  for (let up = node.parent; up; up = up.parent) {
    if (up.type === "RCTScrollView") return true;
  }
  return false;
};

beforeEach(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ use24HourTime: false });
});

describe("the Athkar reminder time picker", () => {
  // An overlay inside scroll content covers the content, not the window.
  it("covers the window, outside the scrolling content", async () => {
    await renderRouter(
      { [ROUTE.route]: () => <AthkarSettings /> },
      {
        initialUrl: ROUTE.href,
        wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
      }
    );
    const time = t("a11y.join", {
      first: t("settings.athkar.notifications.time"),
      second: t("a11y.time.am", { time: "6:00" }),
    });

    await userEvent.press(await screen.findByRole("button", { name: time }));

    const title = t("settings.athkar.notifications.morning.title");
    const modal = modalAbove(screen.getByRole("header", { name: title }));
    expect(modal).not.toBeNull();
    expect(insideScrollView(modal!)).toBe(false);
  });
});

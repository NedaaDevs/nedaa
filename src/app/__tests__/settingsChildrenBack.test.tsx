// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screens must bind to the mock below, not to its empty one.
import FeedbackScreen from "@/app/settings/feedback";
import HijriSettings from "@/app/settings/advance/hijri";
import ProviderSettings from "@/app/settings/advance/provider";
import type { ComponentType } from "react";
import { fireEvent, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useFeedbackDraftStore } from "@/stores/feedbackDraft";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => false }));
jest.mock("@/services/feedback", () => ({
  ...jest.requireActual("@/services/feedback"),
  submitFeedback: jest.fn().mockResolvedValue({ id: "report" }),
}));
// hijri-native is a native module; the Hijri screen reads today's date from it.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: {
    fromTimestamp: () => ({ year: 1448, month: 4, day: 12 }),
    addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
  },
}));

/** Each Settings child and the screen it leads back to with nothing behind. */
const CHILDREN: readonly [BackDestination, ComponentType, BackDestination][] = [
  [BACK_DESTINATION.SETTINGS_PROVIDER, ProviderSettings, BACK_DESTINATION.SETTINGS],
  [BACK_DESTINATION.SETTINGS_HIJRI, HijriSettings, BACK_DESTINATION.SETTINGS_PROVIDER],
  [BACK_DESTINATION.SETTINGS_FEEDBACK, FeedbackScreen, BACK_DESTINATION.SETTINGS],
];

beforeEach(() => {
  useFeedbackDraftStore.setState(useFeedbackDraftStore.getInitialState());
  useAppStore.setState({ locale: AppLocale.EN, hijriDaysOffset: 0 });
});

// Opened cold, as from a link, each goes back to the screen that opens it.
describe.each(CHILDREN)("$route opened with nothing behind", ({ route, href }, Screen, parent) => {
  it("goes back to its parent", async () => {
    await renderRouter(
      { [route]: () => <Screen /> },
      {
        initialUrl: href,
        wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
      }
    );

    expect(
      screen.getByRole("button", {
        name: i18n.t("a11y.backTo", { screen: i18n.t(parent.title) }),
      })
    ).toBeTruthy();
  });
});

describe("feedback, once sent", () => {
  const settingsBack = () =>
    i18n.t("a11y.backTo", { screen: i18n.t(BACK_DESTINATION.SETTINGS.title) });

  it.each([
    ["Back", settingsBack],
    ["Done", () => i18n.t("feedback.success.done")],
  ])("goes back to Settings with %s", async (_control, name) => {
    await renderRouter(
      {
        [BACK_DESTINATION.SETTINGS.route]: () => null,
        [BACK_DESTINATION.SETTINGS_FEEDBACK.route]: () => <FeedbackScreen />,
      },
      {
        initialUrl: BACK_DESTINATION.SETTINGS_FEEDBACK.href,
        wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
      }
    );
    const user = userEvent.setup();

    await user.press(
      screen.getByRole("radio", {
        name: i18n.t("a11y.join", {
          first: i18n.t("feedback.type.feature"),
          second: i18n.t("feedback.kind.featureBody"),
        }),
      })
    );
    fireEvent.changeText(screen.getByLabelText(i18n.t("feedback.messageLabel")), "Friday reminder");
    await user.press(screen.getByRole("button", { name: i18n.t("feedback.send") }));

    expect(await screen.findByText(i18n.t("feedback.success.title"))).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: name() }));

    expect(screen).toHavePathname(BACK_DESTINATION.SETTINGS.href);
  });
});

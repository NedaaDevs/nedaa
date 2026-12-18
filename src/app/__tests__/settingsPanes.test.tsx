// Load the screens before the router test library installs its Reanimated mock.
import SettingsScreen from "@/app/(tabs)/settings";
import ProviderScreen from "@/app/settings/advance/provider";
import TextSizeScreen from "@/app/settings/textSize";
import ThemeScreen from "@/app/settings/theme";
import { StyleSheet } from "react-native";
import AboutScreen from "@/app/settings/about";
import FeedbackScreen from "@/app/settings/feedback";
import PreferencesScreen from "@/app/settings/preferences";
import { Stack, router } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { act, fireEvent, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { rootScreenLayout, tabScreenLayout } from "@/components/navigation/screen-edge";
import { LIST_ROW_PART } from "@/components/ui/list-row";
import { PANE_PART } from "@/components/ui/pane-pair";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { AppDirection } from "@/enums/app";
import i18n from "@/localization/i18n";
import { submitFeedback } from "@/services/feedback";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import { Tier } from "@/types/feedback";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/feedback", () => ({
  ...jest.requireActual("@/services/feedback"),
  submitFeedback: jest.fn(),
}));

const { SETTINGS, SETTINGS_ABOUT, SETTINGS_ALARM, SETTINGS_FEEDBACK, SETTINGS_PREFERENCES } =
  BACK_DESTINATION;
const PREVIEW_SCREENS = [
  [BACK_DESTINATION.SETTINGS_PROVIDER, ProviderScreen],
  [BACK_DESTINATION.SETTINGS_THEME, ThemeScreen],
  [BACK_DESTINATION.SETTINGS_TEXT_SIZE, TextSizeScreen],
] as const;
const [, SETTINGS_TAB] = SETTINGS.route.split("/");
const WIDE = WINDOWS.ipad11;
const NARROW = { ...PHONE, width: 390 };
const t = i18n.t.bind(i18n);
const label = (key: string) => new RegExp(`^${t(key)}(, |$)`);
const renderApp = (
  initialUrl: string = SETTINGS.href,
  isRTL = false,
  SettingsTab: () => ReturnType<typeof SettingsScreen> | null = SettingsScreen
) =>
  renderRouter(
    {
      _layout: () => (
        <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
      ),
      [`${TAB_GROUP}/_layout`]: () => (
        <Tabs
          tabBar={() => null}
          screenOptions={{ headerShown: false }}
          screenLayout={tabScreenLayout}>
          <Tabs.Screen name={SETTINGS_TAB} />
        </Tabs>
      ),
      [SETTINGS.route]: SettingsTab,
      [SETTINGS_ABOUT.route]: AboutScreen,
      [SETTINGS_ALARM.route]: () => null,
      [SETTINGS_FEEDBACK.route]: FeedbackScreen,
      [SETTINGS_PREFERENCES.route]: PreferencesScreen,
      ...Object.fromEntries(PREVIEW_SCREENS.map(([{ route }, Screen]) => [route, Screen])),
    },
    {
      initialUrl,
      wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
    }
  );

const stackOf = (app: Awaited<ReturnType<typeof renderApp>>) =>
  app.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name);
const start = () => within(screen.getByTestId(PANE_PART.START));
const end = () => within(screen.getByTestId(PANE_PART.END));
const message = () => screen.getByLabelText(t("feedback.messageLabel"));

afterEach(async () => {
  await setWindow(PHONE);
});

it("opens Preferences beside the Settings tab and marks its row", async () => {
  await setWindow(WIDE);
  const app = await renderApp();

  expect(end().getByRole("header", { name: t(SETTINGS_PREFERENCES.title) })).toBeOnTheScreen();
  const row = start().getByRole("button", {
    name: label(SETTINGS_PREFERENCES.title),
    selected: true,
  });
  expect(within(row).getByTestId(LIST_ROW_PART.SELECTED)).toBeOnTheScreen();
  expect(stackOf(app)).toEqual([TAB_GROUP]);
});

it("keeps Settings beside a linked detail without inserting the tab in the root stack", async () => {
  await setWindow(WIDE);
  const settingsTab = jest.fn(() => null);
  const app = await renderApp(SETTINGS_FEEDBACK.href, false, settingsTab);
  expect(start().getByRole("header", { name: t(SETTINGS.title) })).toBeOnTheScreen();
  expect(end().getByRole("header", { name: t(SETTINGS_FEEDBACK.title) })).toBeOnTheScreen();
  expect(stackOf(app)).toEqual([SETTINGS_FEEDBACK.route]);
  expect(settingsTab).not.toHaveBeenCalled();

  await userEvent.press(start().getByRole("button", { name: label(SETTINGS_PREFERENCES.title) }));
  expect(stackOf(app)).toEqual([SETTINGS_PREFERENCES.route]);
  expect(end().getByRole("header", { name: t(SETTINGS_PREFERENCES.title) })).toBeOnTheScreen();
});

it("keeps the alarm hub behind a Settings detail when its sidebar opens another detail", async () => {
  await setWindow(WIDE);
  const app = await renderApp();
  await act(() => router.push(SETTINGS_ALARM.href));
  await act(() => router.push(SETTINGS_FEEDBACK.href));

  await userEvent.press(start().getByRole("button", { name: label(SETTINGS_PREFERENCES.title) }));

  expect(stackOf(app)).toEqual([TAB_GROUP, SETTINGS_ALARM.route, SETTINGS_PREFERENCES.route]);
});

it.each(PREVIEW_SCREENS)(
  "pairs the preview inside the Settings detail for %j",
  async ({ href }) => {
    await setWindow(WINDOWS.tabletLargeTurned);
    await renderApp(href);

    const [sidebar] = screen.getAllByTestId(PANE_PART.START);
    expect(within(sidebar).getByRole("header", { name: t(SETTINGS.title) })).toBeOnTheScreen();
    const [detail] = screen.getAllByTestId(PANE_PART.END);
    const preview = within(detail).getByTestId(PANE_PART.END);
    expect(StyleSheet.flatten(preview.props.style)?.width).toBeGreaterThan(0);
  }
);

it("places Settings at the reading start in RTL", async () => {
  await setWindow(WIDE);
  await renderApp(SETTINGS.href, true);
  const layout = await layOutHost(screen.getByTestId(PANE_PART.PAIR), {
    width: WIDE.width,
    direction: AppDirection.RTL,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  const list = layout.span(screen.getByTestId(PANE_PART.START));
  const detail = layout.span(screen.getByTestId(PANE_PART.END));
  expect(list.left).toBeGreaterThan(detail.left + detail.width - 1);
});

it("pushes a page from Settings at 390 points and goes back to the tab", async () => {
  await setWindow(NARROW);
  const app = await renderApp();

  await userEvent.press(screen.getByRole("button", { name: label(SETTINGS_ABOUT.title) }));
  expect(screen.queryByRole("header", { name: t(SETTINGS.title) })).toBeNull();
  expect(stackOf(app)).toEqual([TAB_GROUP, SETTINGS_ABOUT.route]);
  await userEvent.press(
    screen.getByRole("button", { name: t("a11y.backTo", { screen: t(SETTINGS.title) }) })
  );
  expect(stackOf(app)).toEqual([TAB_GROUP]);
  expect(screen.getByRole("header", { name: t(SETTINGS.title) })).toBeOnTheScreen();
});

it("keeps the Feedback input mounted through a fold and restores its draft after switching rows", async () => {
  await setWindow(WIDE);
  const app = await renderApp();
  const user = userEvent.setup();
  const content = "Silent at Fajr";

  await user.press(start().getByRole("button", { name: label(SETTINGS_FEEDBACK.title) }));
  const suggestion = () =>
    screen.getByRole("radio", { name: new RegExp(t("feedback.type.feature")) });
  await user.press(suggestion());
  const input = message();
  const contact = () => screen.getByLabelText(t("feedback.reply.label"));
  await fireEvent.changeText(input, content);
  await fireEvent.changeText(contact(), "reader@example.com");

  await setWindow(NARROW);
  expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
  expect(message()).toBe(input);
  expect(message().props.value).toBe(content);
  await setWindow(WIDE);
  expect(start().getByRole("header", { name: t(SETTINGS.title) })).toBeOnTheScreen();
  expect(message()).toBe(input);

  await user.press(start().getByRole("button", { name: label(SETTINGS_PREFERENCES.title) }));
  expect(stackOf(app)).toEqual([TAB_GROUP, SETTINGS_PREFERENCES.route]);
  await user.press(start().getByRole("button", { name: label(SETTINGS_FEEDBACK.title) }));
  expect(message().props.value).toBe(content);
  expect(contact().props.value).toBe("reader@example.com");

  jest.mocked(submitFeedback).mockResolvedValue({ id: "receipt", tier: Tier.BASIC });
  await user.press(screen.getByRole("button", { name: t("feedback.send") }));
  await screen.findByText(t("feedback.success.title"));
  await act(() => router.back());
  await user.press(start().getByRole("button", { name: label(SETTINGS_FEEDBACK.title) }));
  expect(screen.queryByLabelText(t("feedback.messageLabel"))).toBeNull();
  await user.press(suggestion());
  expect(message().props.value).toBe("");
  expect(contact().props.value).toBe("");
});

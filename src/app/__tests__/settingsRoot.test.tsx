// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import SettingsScreen from "@/app/(tabs)/settings";
import { AppState, Linking, Platform, Share, Text, type AppStateStatus } from "react-native";
import * as Clipboard from "expo-clipboard";
import { usePathname } from "expo-router";
import { act, userEvent, waitFor } from "@testing-library/react-native";
import { PermissionStatus } from "expo-notifications";
import { renderRouter, screen } from "expo-router/testing-library";
import { withTiming } from "react-native-reanimated";
import { getTokenValue } from "tamagui";

import { LIST_GROUP_PART } from "@/components/ui/list-group";
import { isFossBuild } from "@/utils/androidVariant";

import { SECRET_TAP_COUNT } from "@/components/about/VersionLine";
import { ICON_TILE_ID } from "@/components/ui/icon-tile";
import { SKY_PART } from "@/components/ui/sky-background";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import { DEBUG_COPY } from "@/constants/DebugScreens";
import { SETTINGS_LAYOUT, SETTINGS_ROW } from "@/constants/SettingsRoot";
import { PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { STORE_LINKS } from "@/constants/StoreLinks";
import { AppLocale, AppMode, PlatformType, TextSize } from "@/enums/app";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import i18n from "@/localization/i18n";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useAppStore } from "@/stores/app";
import { useDebugModeStore } from "@/stores/debugMode";
import { useLocationStore } from "@/stores/location";
import { useNotificationStore } from "@/stores/notification";
import { usePreferencesStore } from "@/stores/preferences";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useToastStore } from "@/stores/toast";
import { controlProblems } from "@/test-helpers/controls";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { styleOf } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";
import { appVersionLabel } from "@/utils/appVersion";
import * as notificationAccess from "@/utils/notificationAccess";
import * as notifications from "@/utils/notifications";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useAlarmSupported", () => ({ useAlarmSupported: () => true }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock("@/utils/androidVariant", () => ({
  ...jest.requireActual("@/utils/androidVariant"),
  isFossBuild: jest.fn(() => false),
}));

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

/** Every place a root row leads, so a press lands on a real route. */
const DESTINATIONS: readonly BackDestination[] = [
  BACK_DESTINATION.SETTINGS_PREFERENCES,
  BACK_DESTINATION.SETTINGS_THEME,
  BACK_DESTINATION.SETTINGS_LANGUAGE,
  BACK_DESTINATION.SETTINGS_LOCATION,
  BACK_DESTINATION.SETTINGS_PROVIDER,
  BACK_DESTINATION.SETTINGS_ALARM,
  BACK_DESTINATION.SETTINGS_ATHKAR,
  BACK_DESTINATION.SETTINGS_WIDGETS,
  BACK_DESTINATION.SETTINGS_FEEDBACK,
  BACK_DESTINATION.SETTINGS_ABOUT,
];

const renderSettings = () =>
  renderRouter(
    {
      [BACK_DESTINATION.SETTINGS.route]: () => (
        <>
          <SettingsScreen />
          <Pathname />
        </>
      ),
      ...Object.fromEntries(DESTINATIONS.map(({ route }) => [route, () => <Pathname />])),
    },
    {
      initialUrl: BACK_DESTINATION.SETTINGS.href as string,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A row reads as its title, then its summary when it has one. */
const row = (titleKey: string) =>
  screen.getByRole("button", { name: new RegExp(`^${escape(i18n.t(titleKey))}(, |$)`) });

const labelOf = (titleKey: string) => row(titleKey).props.accessibilityLabel as string;

const summaryOf = (titleKey: string) => labelOf(titleKey).slice(i18n.t(titleKey).length + 2);

/** The version line's spoken name, as About reads it. */
const versionName = () => i18n.t("a11y.about.version", { version: appVersionLabel() });

// A row with no destination opens no screen of ours.
type Row = readonly [titleKey: string, destination: BackDestination | null];

/** The sections as drawn: each label, then its rows by title. */
const LAYOUT: readonly { labelKey: string; rows: readonly Row[] }[] = [
  {
    labelKey: "settings.sections.mostUsed",
    rows: [
      ["settings.preferences.title", BACK_DESTINATION.SETTINGS_PREFERENCES],
      ["settings.appearance", BACK_DESTINATION.SETTINGS_THEME],
      ["settings.language", BACK_DESTINATION.SETTINGS_LANGUAGE],
    ],
  },
  {
    labelKey: "settings.sections.place",
    rows: [
      ["settings.location.title", BACK_DESTINATION.SETTINGS_LOCATION],
      [BACK_DESTINATION.SETTINGS_PROVIDER.title, BACK_DESTINATION.SETTINGS_PROVIDER],
    ],
  },
  {
    labelKey: "settings.sections.alerts",
    rows: [
      // The phone's prompt or its settings page.
      ["settings.notification.title", null],
      ["alarm.settings.title", BACK_DESTINATION.SETTINGS_ALARM],
      ["settings.athkar.title", BACK_DESTINATION.SETTINGS_ATHKAR],
    ],
  },
  {
    labelKey: "settings.sections.device",
    rows: [["settings.widgets.title", BACK_DESTINATION.SETTINGS_WIDGETS]],
  },
  {
    labelKey: "brand.name",
    rows: [
      ["feedback.title", BACK_DESTINATION.SETTINGS_FEEDBACK],
      ["settings.about.title", BACK_DESTINATION.SETTINGS_ABOUT],
    ],
  },
];

const ROWS: readonly Row[] = LAYOUT.flatMap(({ rows }) => rows);
const SCREEN_ROWS = ROWS.flatMap(([titleKey, destination]) =>
  destination ? [[titleKey, destination] as const] : []
);

/** Captures AppState listeners: what is live, and a way back to the app. */
const appStateListeners = () => {
  const live = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    live.add(handler);
    return { remove: () => live.delete(handler) };
  });
  return {
    live,
    returnToApp: () =>
      act(async () => {
        [...live].forEach((handler) => handler("active"));
      }),
  };
};

const initialNotifications = useNotificationStore.getState();
const initialAlarms = useAlarmSettingsStore.getState();
const initialProvider = useProviderSettingsStore.getState();
const initialLocation = useLocationStore.getState();
const aladhanId = PRAYER_TIME_PROVIDERS.ALADHAN.id;
const MAKKAH = PRAYER_TIME_PROVIDERS.ALADHAN.methods.find(({ nameKey }) => nameKey === "makkah")!;

beforeEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  jest.mocked(withTiming).mockClear();
  useAppStore.setState({ locale: AppLocale.EN, mode: AppMode.SYSTEM, hijriDaysOffset: 0 });
  useLocationStore.setState({
    localizedLocation: { city: "Riyadh", country: "Saudi Arabia" },
    locationDetails: initialLocation.locationDetails,
  });
  useNotificationStore.setState({
    settings: initialNotifications.settings,
    morningNotification: initialNotifications.morningNotification,
    eveningNotification: initialNotifications.eveningNotification,
  });
  useAlarmSettingsStore.setState({ fajr: initialAlarms.fajr, friday: initialAlarms.friday });
  useProviderSettingsStore.setState({ allSettings: initialProvider.allSettings, inEffect: null });
  usePreferencesStore.setState({ use24HourTime: true, textSize: TextSize.DEFAULT });
  useToastStore.setState({ toast: null });
  jest.spyOn(notifications, "checkPermissions").mockResolvedValue({
    status: PermissionStatus.GRANTED,
  });
});

describe("Settings root", () => {
  it("draws the sky behind its content", async () => {
    await renderSettings();

    expect(screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true }).length).toBe(1);
  });

  it("labels its five sections in order", async () => {
    await renderSettings();
    const labels = LAYOUT.map(({ labelKey }) => i18n.t(labelKey));

    const headers = screen
      .getAllByRole("header")
      .map((node) => node.props.children)
      .filter((text) => labels.includes(text));

    expect(headers).toEqual(labels);
  });

  it("draws the rows in the order the design gives", async () => {
    await renderSettings();
    const titles = ROWS.map(([key]) => i18n.t(key));

    const drawn = screen
      .getAllByRole("button")
      .map((node) => String(node.props.accessibilityLabel))
      .map((label) => titles.find((title) => label === title || label.startsWith(`${title}, `)))
      .filter(Boolean);

    expect(drawn).toEqual(titles);
  });

  it("sets every row's icon on a tinted tile", async () => {
    await renderSettings();

    expect(screen.getAllByTestId(ICON_TILE_ID, { includeHiddenElements: true })).toHaveLength(
      ROWS.length
    );
  });

  it.each(SCREEN_ROWS)("opens %s", async (titleKey, destination) => {
    await renderSettings();

    await userEvent.press(row(titleKey));

    expect(screen.getByTestId("pathname")).toHaveTextContent(normalizeRoutePath(destination.href));
  });

  it.each(SCREEN_ROWS)("tells a screen reader where %s leads", async (titleKey) => {
    await renderSettings();

    expect(row(titleKey).props.accessibilityHint).toBe(
      i18n.t("a11y.opens", { name: i18n.t(titleKey) })
    );
  });

  it.each([
    "notification.customSound.title",
    "settings.help.title",
    "settings.acknowledgements.title",
    "whatsNew.title",
  ])("leaves %s off the root", async (key) => {
    await renderSettings();

    expect(
      screen.queryByRole("button", { name: new RegExp(`^${escape(i18n.t(key))}`) })
    ).toBeNull();
  });

  // Malay has no Athkar texts, so its settings would lead nowhere.
  it("leaves Athkar off in a locale without Athkar", async () => {
    useAppStore.setState({ locale: AppLocale.MS });
    await renderSettings();

    expect(
      screen.queryByRole("button", {
        name: new RegExp(`^${escape(i18n.t("settings.athkar.title"))}`),
      })
    ).toBeNull();
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderSettings();

    expect(controlProblems()).toEqual([]);
  });

  it("ends with the app version and build, as text", async () => {
    await renderSettings();

    expect(screen.getByLabelText(versionName())).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: versionName() })).toBeNull();
  });

  // The column's gap is the whole step; the line adds no padding of its own.
  it("sets the version one section step under the last section", async () => {
    await renderSettings();

    const line = screen.getByLabelText(versionName());
    const step = Number(styleOf(line.parent!).gap) + Number(styleOf(line).paddingTop ?? 0);
    expect(step).toBe(getTokenValue("$section", "space"));
  });

  // Debug mode turns on from About alone.
  it("leaves debug mode alone after the debug taps on the version", async () => {
    useDebugModeStore.setState({ isEnabled: false });
    await renderSettings();
    const user = userEvent.setup();

    for (let i = 0; i < SECRET_TAP_COUNT; i++) {
      await user.press(screen.getByLabelText(versionName()));
    }

    expect(useDebugModeStore.getState().isEnabled).toBe(false);
  });

  it("shows no debug badge while debug mode is on", async () => {
    useDebugModeStore.setState({ isEnabled: true });
    await renderSettings();

    expect(screen.getByLabelText(versionName())).toBeOnTheScreen();
    expect(screen.queryByText(DEBUG_COPY.ON)).toBeNull();
  });

  it("places every row in exactly one section", () => {
    const placed = SETTINGS_LAYOUT.flatMap(({ rows }) => rows);

    expect([...placed].sort()).toEqual(Object.values(SETTINGS_ROW).sort());
  });
});

describe("Settings root summaries", () => {
  it("names the clock and the text size under Preferences", async () => {
    usePreferencesStore.setState({ use24HourTime: false, textSize: TextSize.LARGE });
    await renderSettings();

    expect(summaryOf("settings.preferences.title")).toBe(
      i18n.t("settings.summary.preferences", {
        clock: i18n.t("settings.summary.clock12"),
        size: i18n.t("settings.textSize.options.large"),
      })
    );
  });

  it("names 24-hour time in the summary's own words", async () => {
    usePreferencesStore.setState({ use24HourTime: true, textSize: TextSize.DEFAULT });
    await renderSettings();

    expect(summaryOf("settings.preferences.title")).toBe(
      i18n.t("settings.summary.preferences", {
        clock: i18n.t("settings.summary.clock24"),
        size: i18n.t("settings.textSize.options.default"),
      })
    );
  });

  it("names the appearance mode", async () => {
    useAppStore.setState({ mode: AppMode.DARK });
    await renderSettings();

    expect(summaryOf("settings.appearance")).toBe(i18n.t("settings.themes.dark.title"));
  });

  it("names the language in its own words", async () => {
    await renderSettings();

    expect(summaryOf("settings.language")).toBe(i18n.t("settings.languages.en.nativeTitle"));
  });

  it("names the place as More does", async () => {
    await renderSettings();

    expect(summaryOf("settings.location.title")).toBe("Riyadh, Saudi Arabia");
  });

  it.each([
    ["the city alone", { city: "Riyadh", country: "" }, "Riyadh"],
    ["the country when no city is known", { city: "", country: "Saudi Arabia" }, "Saudi Arabia"],
  ])("names %s", async (_, localizedLocation, expected) => {
    useLocationStore.setState({ localizedLocation });
    await renderSettings();

    expect(summaryOf("settings.location.title")).toBe(expected);
  });

  // A place found but not yet named is set, so "not set" would be false.
  it("gives no summary to a place with no name yet", async () => {
    useLocationStore.setState({ localizedLocation: { city: "", country: "" } });
    await renderSettings();

    expect(labelOf("settings.location.title")).toBe(i18n.t("settings.location.title"));
  });

  it("names the chosen calculation method", async () => {
    useProviderSettingsStore.setState({
      allSettings: { [aladhanId]: { ...initialProvider.allSettings[aladhanId], method: 3 } },
    });
    await renderSettings();

    expect(summaryOf(BACK_DESTINATION.SETTINGS_PROVIDER.title)).toBe(
      i18n.t("providers.aladhan.methods.mwl")
    );
  });

  it("names the method the provider picked when none is chosen", async () => {
    useProviderSettingsStore.setState({ inEffect: { method: MAKKAH.id } });
    await renderSettings();

    expect(summaryOf(BACK_DESTINATION.SETTINGS_PROVIDER.title)).toBe(
      i18n.t(`providers.aladhan.methods.${MAKKAH.nameKey}`)
    );
  });

  it("says the method follows the place when none is chosen", async () => {
    await renderSettings();

    expect(summaryOf(BACK_DESTINATION.SETTINGS_PROVIDER.title)).toBe(
      i18n.t("settings.summary.methodAuto")
    );
  });

  it.each([
    [PermissionStatus.GRANTED, "settings.notification.allowed"],
    [PermissionStatus.UNDETERMINED, "settings.notification.notAsked"],
    [PermissionStatus.DENIED, "settings.summary.notificationsNotAllowed"],
  ])("says the phone's permission when it is %s", async (status, key) => {
    jest.spyOn(notifications, "checkPermissions").mockResolvedValue({ status });
    await renderSettings();

    await waitFor(() => expect(summaryOf("settings.notification.title")).toBe(i18n.t(key)));
  });

  it("reads the permission again on a return to the app", async () => {
    const appState = appStateListeners();
    const check = jest
      .spyOn(notifications, "checkPermissions")
      .mockResolvedValue({ status: PermissionStatus.DENIED });
    await renderSettings();
    await waitFor(() =>
      expect(summaryOf("settings.notification.title")).toBe(
        i18n.t("settings.summary.notificationsNotAllowed")
      )
    );

    check.mockResolvedValue({ status: PermissionStatus.GRANTED });
    await act(async () => {
      [...appState.live].forEach((handler) => {
        handler("background");
        handler("active");
      });
    });

    await waitFor(() =>
      expect(summaryOf("settings.notification.title")).toBe(i18n.t("settings.notification.allowed"))
    );
  });

  // iOS lists no Notifications entry for an app that never asked.
  it("asks in place when the phone has never asked", async () => {
    jest
      .spyOn(notifications, "checkPermissions")
      .mockResolvedValue({ status: PermissionStatus.UNDETERMINED });
    const ask = jest
      .spyOn(notifications, "requestNotificationPermission")
      .mockResolvedValue({ status: PermissionStatus.GRANTED } as never);
    await renderSettings();
    await waitFor(() =>
      expect(row("settings.notification.title").props.accessibilityHint).toBe(
        i18n.t("a11y.alerts.permission.allowHint")
      )
    );

    await userEvent.press(row("settings.notification.title"));

    expect(ask).toHaveBeenCalled();
  });

  it.each([PermissionStatus.GRANTED, PermissionStatus.DENIED])(
    "opens the phone's settings when the permission is %s",
    async (status) => {
      jest.spyOn(notifications, "checkPermissions").mockResolvedValue({ status });
      const openPhone = jest
        .spyOn(notificationAccess, "openPhoneNotificationSettings")
        .mockResolvedValue();
      await renderSettings();
      await waitFor(() =>
        expect(row("settings.notification.title").props.accessibilityHint).toBe(
          i18n.t("a11y.settings.notification.openHint")
        )
      );

      await userEvent.press(row("settings.notification.title"));

      expect(openPhone).toHaveBeenCalled();
      expect(screen.getByTestId("pathname")).toHaveTextContent(
        normalizeRoutePath(BACK_DESTINATION.SETTINGS.href)
      );
    }
  );

  // The scheduler sends nothing without the phone's permission.
  it("reads Athkar reminders as not allowed while the phone blocks notifications", async () => {
    jest
      .spyOn(notifications, "checkPermissions")
      .mockResolvedValue({ status: PermissionStatus.DENIED });
    useNotificationStore.setState({
      morningNotification: { ...initialNotifications.morningNotification, enabled: true },
    });
    await renderSettings();

    await waitFor(() =>
      expect(summaryOf("settings.athkar.title")).toBe(i18n.t("settings.summary.athkar.notAllowed"))
    );
  });

  it("names the alarms that are on, in More's words", async () => {
    useAlarmSettingsStore.setState({ fajr: { ...initialAlarms.fajr, enabled: true } });
    await renderSettings();

    expect(summaryOf("alarm.settings.title")).toBe(i18n.t("prayerTimes.fajr"));
  });

  it.each([
    [false, false, "settings.summary.athkar.off"],
    [true, false, "settings.summary.athkar.morning"],
    [false, true, "settings.summary.athkar.evening"],
    [true, true, "settings.summary.athkar.both"],
  ])("reads Athkar reminders morning=%s evening=%s", async (morning, evening, key) => {
    useNotificationStore.setState({
      morningNotification: { ...initialNotifications.morningNotification, enabled: morning },
      eveningNotification: { ...initialNotifications.eveningNotification, enabled: evening },
    });
    await renderSettings();

    expect(summaryOf("settings.athkar.title")).toBe(i18n.t(key));
  });

  it("gives Widgets no summary", async () => {
    await renderSettings();

    expect(labelOf("settings.widgets.title")).toBe(i18n.t("settings.widgets.title"));
  });

  it("says what Send feedback is for", async () => {
    await renderSettings();

    expect(summaryOf("feedback.title")).toBe(i18n.t("settings.about.feedbackSummary"));
  });

  it("sums up About", async () => {
    await renderSettings();

    expect(summaryOf("settings.about.title")).toBe(i18n.t("settings.summary.about"));
  });
});

describe("Rate and Share", () => {
  const rate = () => screen.getByRole("button", { name: i18n.t("settings.rateApp") });
  const share = () => screen.getByRole("button", { name: i18n.t("settings.shareApp") });
  const thanks = () => screen.queryAllByRole("button", { name: i18n.t("settings.thankYou") });

  beforeEach(() => {
    jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  });

  it("opens the store to rate, and thanks on the way back", async () => {
    const appState = appStateListeners();
    await renderSettings();

    await userEvent.press(rate());
    expect(Linking.openURL).toHaveBeenCalledWith(STORE_LINKS.iosReview);
    expect(thanks()).toHaveLength(0);

    await appState.returnToApp();

    expect(thanks()).toHaveLength(1);
  });

  it("waits for the way back only once the store has opened", async () => {
    let opened = () => {};
    jest
      .spyOn(Linking, "openURL")
      .mockReturnValue(new Promise<void>((resolve) => (opened = resolve)));
    const appState = appStateListeners();
    await renderSettings();
    const before = appState.live.size;

    await userEvent.press(rate());
    expect(appState.live.size).toBe(before);

    await act(async () => opened());

    expect(appState.live.size).toBe(before + 1);
  });

  it("does not wait for a return when the store cannot open", async () => {
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no store"));
    const appState = appStateListeners();
    await renderSettings();
    const before = appState.live.size;

    await userEvent.press(rate());

    expect(appState.live.size).toBe(before);
  });

  // Android has no review page to fall back from; the web listing stands in.
  it("waits for the way back from Android's fallback link", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    jest
      .spyOn(Linking, "openURL")
      .mockRejectedValueOnce(new Error("no Play Store"))
      .mockResolvedValueOnce(undefined);
    const appState = appStateListeners();
    await renderSettings();
    const before = appState.live.size;

    await userEvent.press(rate());

    expect(Linking.openURL).toHaveBeenLastCalledWith(STORE_LINKS.androidFallback);
    expect(appState.live.size).toBe(before + 1);
  });

  it("does not wait when Android's fallback link fails too", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no browser"));
    const appState = appStateListeners();
    await renderSettings();
    const before = appState.live.size;

    await userEvent.press(rate());

    expect(appState.live.size).toBe(before);
  });

  it("waits for the way back with one listener however often Rate is pressed", async () => {
    const appState = appStateListeners();
    await renderSettings();
    // Other parts of the screen follow the app state too.
    const before = appState.live.size;

    await userEvent.press(rate());
    await userEvent.press(rate());

    expect(appState.live.size).toBe(before + 1);
  });

  it("stops waiting when the screen goes", async () => {
    const appState = appStateListeners();
    const { unmount } = await renderSettings();

    await userEvent.press(rate());
    await act(async () => unmount());

    expect(appState.live.size).toBe(0);
  });

  it("thanks once a share goes through", async () => {
    await renderSettings();

    await userEvent.press(share());

    expect(Share.share).toHaveBeenCalledWith({ message: i18n.t("settings.shareMessage") });
    expect(thanks()).toHaveLength(1);
  });

  it("does not thank a dismissed share", async () => {
    jest
      .mocked(Share.share)
      .mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    await renderSettings();

    await userEvent.press(share());

    expect(thanks()).toHaveLength(0);
  });

  it("returns to Rate once the thanks has shown", async () => {
    jest.useFakeTimers();
    const appState = appStateListeners();
    await renderSettings();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    await user.press(rate());
    await appState.returnToApp();
    await act(async () => {
      jest.runOnlyPendingTimers();
    });

    expect(thanks()).toHaveLength(0);
    expect(rate()).toBeTruthy();
  });

  it("copies the link on a long press of Share", async () => {
    await renderSettings();

    await userEvent.longPress(share());

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(STORE_LINKS.share);
    expect(useToastStore.getState().toast?.message).toBe(i18n.t("settings.linkCopied"));
  });

  it("shows nothing when the share sheet fails", async () => {
    jest.mocked(Share.share).mockRejectedValue(new Error("no sheet"));
    await renderSettings();

    await userEvent.press(share());

    expect(thanks()).toHaveLength(0);
  });

  it("confirms no copy when the clipboard fails", async () => {
    jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error("no clipboard"));
    await renderSettings();

    await userEvent.longPress(share());

    expect(useToastStore.getState().toast).toBeNull();
  });

  it("copies nothing on a long press of the thanks", async () => {
    await renderSettings();
    await userEvent.press(share());
    jest.mocked(Clipboard.setStringAsync).mockClear();

    await userEvent.longPress(thanks()[0]);

    expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
  });

  it("tells a screen reader what each tile does", async () => {
    await renderSettings();

    expect(rate().props.accessibilityHint).toBe(i18n.t("a11y.settings.rateHint"));
    expect(share().props.accessibilityHint).toBe(i18n.t("a11y.settings.shareHint"));
  });

  it("animates the thanks in", async () => {
    await renderSettings();
    jest.mocked(withTiming).mockClear();

    await userEvent.press(share());

    expect(withTiming).toHaveBeenCalled();
  });

  // Reduce Motion lands the thanks at once rather than animating it faster.
  it("lands the thanks without animating under Reduce Motion", async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    await renderSettings();
    jest.mocked(withTiming).mockClear();

    await userEvent.press(share());

    expect(thanks()).toHaveLength(1);
    expect(withTiming).not.toHaveBeenCalled();
  });
});

describe("Share in the foss build", () => {
  const rules = () => screen.queryAllByTestId(LIST_GROUP_PART.DIVIDER).length;

  afterEach(() => jest.mocked(isFossBuild).mockReturnValue(false));

  it("is a row ruled off from the rows under it, and shares when pressed", async () => {
    const shared = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    const store = await renderSettings();
    const storeRules = rules();
    store.unmount();

    jest.mocked(isFossBuild).mockReturnValue(true);
    await renderSettings();
    // Share, Send feedback, About: two rules where the store build draws none.
    expect(rules()).toBe(storeRules + 2);
    expect(screen.queryByRole("button", { name: i18n.t("settings.rateApp") })).toBeNull();

    const summary = i18n.t("settings.summary.share");
    const row = screen.getByRole("button", { name: new RegExp(summary) });
    await userEvent.press(row);
    expect(shared).toHaveBeenCalledTimes(1);
    await userEvent.longPress(row);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(STORE_LINKS.share);
  });
});

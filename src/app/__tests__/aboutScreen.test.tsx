// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import AboutScreen from "@/app/settings/about";
import { Text } from "react-native";
import * as Haptics from "expo-haptics";
import { usePathname } from "expo-router";
import { act, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { getTokenValue } from "tamagui";

import { SECRET_TAP_COUNT, TAP_WINDOW_MS } from "@/components/about/VersionLine";
import { ICON_TILE_ID } from "@/components/ui/icon-tile";
import { SKY_PART } from "@/components/ui/sky-background";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import { DEBUG_COPY, DEBUG_SCREEN } from "@/constants/DebugScreens";
import { ONBOARDING_STEP } from "@/constants/Onboarding";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useDebugModeStore } from "@/stores/debugMode";
import { useLocationStore } from "@/stores/location";
import { APP_NAME_LATIN } from "@/constants/App";
import {
  clearCityCheckMemory,
  runCityCheckNow,
  showCityCheckMemory,
  showNamedCityChange,
  showUnnamedCityChange,
} from "@/utils/cityCheckDebug";
import { appVersionLabel } from "@/utils/appVersion";
import { LTR_ISOLATE } from "@/utils/digits";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { styleOf } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";

jest.mock("@/utils/cityCheckDebug", () => ({
  runCityCheckNow: jest.fn(),
  showCityCheckMemory: jest.fn(),
  clearCityCheckMemory: jest.fn(),
  showNamedCityChange: jest.fn(),
  showUnnamedCityChange: jest.fn(),
}));

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const mockOffersUpdateCheck = jest.fn(() => false);
jest.mock("@/utils/updateCheckOffered", () => ({
  offersUpdateCheck: () => mockOffersUpdateCheck(),
}));

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

/** The rows About leads to, in the order it draws them. */
const ROWS: readonly { titleKey: string; summaryKey: string; to: BackDestination }[] = [
  {
    titleKey: "settings.privacy.title",
    summaryKey: "settings.about.privacySummary",
    to: BACK_DESTINATION.SETTINGS_PRIVACY,
  },
  {
    titleKey: "settings.acknowledgements.title",
    summaryKey: "settings.about.acknowledgementsSummary",
    to: BACK_DESTINATION.SETTINGS_ACKNOWLEDGEMENTS,
  },
  {
    titleKey: "settings.help.title",
    summaryKey: "settings.about.helpSummary",
    to: BACK_DESTINATION.SETTINGS_HELP,
  },
];

const rowName = ({ titleKey, summaryKey }: (typeof ROWS)[number]) =>
  `${i18n.t(titleKey)}, ${i18n.t(summaryKey)}`;

const DEBUG_SCREENS = Object.values(DEBUG_SCREEN);

const renderAbout = () =>
  renderRouter(
    {
      [BACK_DESTINATION.SETTINGS_ABOUT.route]: () => (
        <>
          <AboutScreen />
          <Pathname />
        </>
      ),
      ...Object.fromEntries(ROWS.map(({ to }) => [to.route, () => <Pathname />])),
      ...Object.fromEntries(DEBUG_SCREENS.map(({ route }) => [route, () => <Pathname />])),
    },
    {
      initialUrl: BACK_DESTINATION.SETTINGS_ABOUT.href as string,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const versionLine = () =>
  screen.getByLabelText(i18n.t("a11y.about.version", { version: appVersionLabel() }));

const tapVersion = async (times: number) => {
  const user = userEvent.setup();
  for (let i = 0; i < times; i++) await user.press(versionLine());
};

const developerHeader = () => screen.queryByRole("header", { name: DEBUG_COPY.SECTION });

describe("About", () => {
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN });
    useDebugModeStore.setState({ isEnabled: false });
  });

  // The tree is still mounted here, so the language reset runs inside act.
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it("draws the sky behind its content", async () => {
    await renderAbout();

    expect(screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true }).length).toBe(1);
  });

  it("heads the screen with its name", async () => {
    await renderAbout();

    expect(screen.getByRole("header", { name: i18n.t("settings.about.title") })).toBeTruthy();
  });

  it("titles its two sections in order", async () => {
    await renderAbout();

    const headers = screen.getAllByRole("header");
    const order = [i18n.t("brand.name"), i18n.t("settings.about.helpSection")].map((name) =>
      headers.indexOf(screen.getByRole("header", { name }))
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("lists privacy, acknowledgements and help in order", async () => {
    await renderAbout();

    const labels = screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);
    expect(labels.filter((label) => ROWS.map(rowName).includes(label))).toEqual(ROWS.map(rowName));
  });

  // Feedback has one home: the Settings root.
  it("leaves feedback to the Settings root", async () => {
    await renderAbout();

    expect(
      screen.queryByRole("button", { name: new RegExp(`^${i18n.t("feedback.title")}`) })
    ).toBeNull();
  });

  it("sets each row's icon on the tinted tile", async () => {
    await renderAbout();

    expect(screen.getAllByTestId(ICON_TILE_ID, { includeHiddenElements: true })).toHaveLength(
      ROWS.length
    );
  });

  it("tells a screen reader where each row leads", async () => {
    await renderAbout();

    for (const row of ROWS) {
      expect(screen.getByRole("button", { name: rowName(row) }).props.accessibilityHint).toBe(
        i18n.t("a11y.opens", { name: i18n.t(row.titleKey) })
      );
    }
  });

  it("shows each row's summary in full", async () => {
    await renderAbout();

    for (const { summaryKey } of ROWS) {
      expect(screen.getByText(i18n.t(summaryKey)).props.numberOfLines).toBeUndefined();
    }
  });

  it.each(ROWS)("opens $to.route from its row", async (row) => {
    await renderAbout();

    await userEvent.press(screen.getByRole("button", { name: rowName(row) }));

    expect(screen.getByTestId("pathname")).toHaveTextContent(normalizeRoutePath(row.to.href));
  });

  describe("the update rows", () => {
    const updates = () => screen.queryByRole("header", { name: i18n.t("updateCheck.section") });
    const autoCheck = () =>
      screen.queryByRole("switch", { name: new RegExp(`^${i18n.t("updateCheck.auto")}`) });
    afterEach(() => mockOffersUpdateCheck.mockReturnValue(false));

    it("show the check and its setting in an install that looks for updates", async () => {
      mockOffersUpdateCheck.mockReturnValue(true);
      await renderAbout();

      expect(updates()).toBeTruthy();
      expect(autoCheck()).toBeTruthy();
    });

    it("stay off in every other install", async () => {
      await renderAbout();

      expect(updates()).toBeNull();
      expect(autoCheck()).toBeNull();
      expect(screen.queryByText(i18n.t("updateCheck.check"))).toBeNull();
    });
  });

  it("leaves the release notes card off", async () => {
    await renderAbout();

    expect(
      screen.queryByRole("button", {
        name: new RegExp(`^${i18n.t("settings.about.releaseTitle")}`),
      })
    ).toBeNull();
  });

  it("shows the app version and build", async () => {
    await renderAbout();

    expect(versionLine()).toBeTruthy();
    expect(versionLine()).toHaveStyle({ minHeight: 44 });
  });

  // The column's gap is the whole step; the line adds no padding of its own.
  it("sets the version one section step under the last section", async () => {
    await renderAbout();

    const line = versionLine().parent!;
    const step = Number(styleOf(line.parent!).gap) + Number(styleOf(line).paddingTop ?? 0);
    expect(step).toBe(getTokenValue("$section", "space"));
  });

  // The version is a Latin identifier in every language, read left to right.
  it("writes the version line in Latin, isolated left to right, in Arabic too", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    await i18n.changeLanguage(AppLocale.AR);
    await renderAbout();

    expect(
      screen.getByText(
        `${LTR_ISOLATE.OPEN}${APP_NAME_LATIN} · ${appVersionLabel()}${LTR_ISOLATE.CLOSE}`
      )
    ).toBeTruthy();
  });

  it("reads the brand with the Arabic comma in Arabic", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    await i18n.changeLanguage(AppLocale.AR);
    await renderAbout();

    expect(
      screen.getByLabelText(`${i18n.t("brand.name")}، ${i18n.t("settings.about.tagline")}`)
    ).toBeTruthy();
  });

  it("hides the developer rows while debug mode is off", async () => {
    await renderAbout();

    expect(developerHeader()).toBeNull();
    expect(screen.queryByText(DEBUG_COPY.ON)).toBeNull();
  });

  it("shows the developer rows while debug mode is on", async () => {
    useDebugModeStore.setState({ isEnabled: true });
    await renderAbout();

    expect(developerHeader()).toBeTruthy();
    expect(screen.getByText(DEBUG_COPY.ON)).toBeTruthy();
    for (const { label } of DEBUG_SCREENS) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
  });

  // Debug rows are not product rows, so their icons stay bare.
  it("leaves the developer rows' icons bare", async () => {
    useDebugModeStore.setState({ isEnabled: true });
    await renderAbout();

    expect(screen.getAllByTestId(ICON_TILE_ID, { includeHiddenElements: true })).toHaveLength(
      ROWS.length
    );
  });

  it("opens a debug screen from its row", async () => {
    useDebugModeStore.setState({ isEnabled: true });
    await renderAbout();
    const [first] = DEBUG_SCREENS;

    await userEvent.press(screen.getByRole("button", { name: first.label }));

    expect(screen.getByTestId("pathname")).toHaveTextContent(normalizeRoutePath(first.href));
  });

  describe("restart onboarding row", () => {
    const restartRow = () => screen.queryByRole("button", { name: DEBUG_COPY.RESTART_ONBOARDING });

    beforeEach(() => {
      useAppStore.setState({ isFirstRun: false, onboardingStep: ONBOARDING_STEP.CITY });
      useLocationStore.setState({ localizedLocation: { city: "Makkah", country: "Saudi Arabia" } });
    });

    it("hides the row while debug mode is off", async () => {
      await renderAbout();

      expect(restartRow()).toBeNull();
    });

    it("shows the row after the debug screens while debug mode is on", async () => {
      useDebugModeStore.setState({ isEnabled: true });
      await renderAbout();

      const labels = screen.getAllByRole("button").map((node) => node.props.accessibilityLabel);
      expect(labels.slice(-(DEBUG_SCREENS.length + 7), -6)).toEqual([
        ...DEBUG_SCREENS.map(({ label }) => label),
        DEBUG_COPY.RESTART_ONBOARDING,
      ]);
      expect(labels.at(-6)).toContain(DEBUG_COPY.PHONE_ZONE);
      expect(labels.slice(-5)).toEqual([
        DEBUG_COPY.SHOW_CITY_CHANGE,
        DEBUG_COPY.SHOW_CITY_CHANGE_UNNAMED,
        DEBUG_COPY.RUN_CITY_CHECK,
        DEBUG_COPY.SHOW_CITY_CHECK_MEMORY,
        DEBUG_COPY.CLEAR_CITY_CHECK_MEMORY,
      ]);
    });

    it("says what the row does", async () => {
      useDebugModeStore.setState({ isEnabled: true });
      await renderAbout();

      expect(restartRow()?.props.accessibilityHint).toBe(DEBUG_COPY.RESTART_ONBOARDING_HINT);
    });

    it("starts the first run again from the first step when pressed", async () => {
      useDebugModeStore.setState({ isEnabled: true });
      await renderAbout();

      await userEvent.press(restartRow()!);

      expect(useAppStore.getState().isFirstRun).toBe(true);
      expect(useAppStore.getState().onboardingStep).toBeNull();
    });

    it("keeps the saved city when pressed", async () => {
      useDebugModeStore.setState({ isEnabled: true });
      await renderAbout();

      await userEvent.press(restartRow()!);

      expect(useLocationStore.getState().localizedLocation).toEqual({
        city: "Makkah",
        country: "Saudi Arabia",
      });
    });

    it("gives a selection haptic when pressed", async () => {
      const selection = jest.spyOn(Haptics, "selectionAsync").mockResolvedValue();
      useDebugModeStore.setState({ isEnabled: true });
      await renderAbout();

      await userEvent.press(restartRow()!);

      expect(selection).toHaveBeenCalledTimes(1);
      selection.mockRestore();
    });
  });

  describe("city check rows", () => {
    const CITY_CHECK_ROWS = [
      [DEBUG_COPY.SHOW_CITY_CHANGE, showNamedCityChange],
      [DEBUG_COPY.SHOW_CITY_CHANGE_UNNAMED, showUnnamedCityChange],
      [DEBUG_COPY.RUN_CITY_CHECK, runCityCheckNow],
      [DEBUG_COPY.SHOW_CITY_CHECK_MEMORY, showCityCheckMemory],
      [DEBUG_COPY.CLEAR_CITY_CHECK_MEMORY, clearCityCheckMemory],
    ] as const;

    it.each(CITY_CHECK_ROWS)("hides %s while debug mode is off", async (name) => {
      await renderAbout();

      expect(screen.queryByRole("button", { name })).toBeNull();
    });

    it.each(CITY_CHECK_ROWS)("runs the action of %s when pressed", async (name, action) => {
      useDebugModeStore.setState({ isEnabled: true });
      await renderAbout();

      await userEvent.press(screen.getByRole("button", { name }));

      expect(action).toHaveBeenCalledTimes(1);
    });
  });

  it("turns debug mode on after the debug taps on the version", async () => {
    await renderAbout();

    await tapVersion(SECRET_TAP_COUNT);

    expect(useDebugModeStore.getState().isEnabled).toBe(true);
    expect(developerHeader()).toBeTruthy();
  });

  it("leaves debug mode alone one tap short", async () => {
    await renderAbout();

    await tapVersion(SECRET_TAP_COUNT - 1);

    expect(useDebugModeStore.getState().isEnabled).toBe(false);
  });

  it("turns debug mode off after the debug taps again", async () => {
    useDebugModeStore.setState({ isEnabled: true });
    await renderAbout();

    await tapVersion(SECRET_TAP_COUNT);

    expect(useDebugModeStore.getState().isEnabled).toBe(false);
    expect(developerHeader()).toBeNull();
  });

  // Taps spread past the window start the count again.
  it("starts the count again after a pause", async () => {
    await renderAbout();
    // After render: the router harness installs fake timers, which replace Date.
    const now = jest.spyOn(Date, "now");

    now.mockReturnValue(0);
    await tapVersion(SECRET_TAP_COUNT - 1);
    now.mockReturnValue(TAP_WINDOW_MS + 1);
    await tapVersion(1);

    now.mockRestore();
    expect(useDebugModeStore.getState().isEnabled).toBe(false);
  });
});

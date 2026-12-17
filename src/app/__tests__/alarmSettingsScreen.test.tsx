// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import AlarmSettings from "@/app/settings/alarm";
import AlarmTypeSettingsScreen from "@/app/settings/alarm/[type]";
import { rootScreenLayout } from "@/components/navigation/screen-edge";
import { Platform, Text } from "react-native";
import { Stack, usePathname } from "expo-router";
import { act, render, userEvent } from "@testing-library/react-native";
import { renderRouter, screen, within } from "expo-router/testing-library";
import { AlarmClock } from "lucide-react-native";

import { ALARMS_FIRST } from "@/components/navigation/pane-families/alarms";
import { AlarmHubRow } from "@/components/alarm/hub/AlarmHubRow";
import { LIST_ROW_PART } from "@/components/ui/list-row";
import { PANE_PART } from "@/components/ui/pane-pair";
import {
  ALARM_PERMISSION,
  ALARM_PERMISSION_TITLE_KEY,
  ALARM_SETTINGS_ROUTE,
  ALARM_TYPE,
  type AlarmPermissionId,
} from "@/constants/Alarm";
import { ALARM_HUB_PART } from "@/constants/AlarmHub";
import { FEEDBACK_AREA } from "@/constants/Feedback";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { E2E_ID } from "@/constants/E2E";
import { PANES } from "@/constants/Panes";
import { WAKE_TASK_ID } from "@/constants/WakeTask";
import { WAKE_TASK_NAME_KEY } from "@/constants/WakeTaskShell";
import { AppLocale, PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmGuideStore } from "@/stores/alarmGuide";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useAlarmStreakStore } from "@/stores/alarmStreak";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { armFajr, fajrRecord } from "@/test-helpers/armedAlarm";
import { later } from "@/test-helpers/promises";
import { holdHydration } from "@/test-helpers/hydration";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, setWindow } from "@/test-helpers/window";
import { Report } from "@/types/feedback";
import {
  readAlarmPermissions,
  requestAlarmPermission,
  type AlarmPermission,
} from "@/utils/alarmPermissions";
import { deviceTimeZone } from "@/utils/date";
import { paneLayout } from "@/utils/paneLayout";
import { spokenClockTime } from "@/utils/spokenClockTime";
import { wakeTaskFor } from "@/utils/wakeTasks";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("expo-alarm", () => ({ ...jest.requireActual("expo-alarm") }));
jest.mock("@/utils/alarmPermissions", () => ({
  ...jest.requireActual("@/utils/alarmPermissions"),
  readAlarmPermissions: jest.fn(),
  requestAlarmPermission: jest.fn(),
}));

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const renderScreen = () =>
  renderRouter(
    {
      [BACK_DESTINATION.SETTINGS_ALARM.route]: () => <AlarmSettings />,
      [BACK_DESTINATION.SETTINGS_LOCATION.route]: () => <Pathname />,
      [BACK_DESTINATION.SETTINGS_FEEDBACK.route]: () => <Pathname />,
      [ALARM_SETTINGS_ROUTE]: () => <Pathname />,
    },
    {
      initialUrl: BACK_DESTINATION.SETTINGS_ALARM.href as string,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const customSounds = () =>
  screen.queryByRole("button", { name: i18n.t("notification.customSound.manage") });

const {
  NOTIFICATIONS: N,
  EXACT_ALARM: E,
  FULL_SCREEN: F,
  OVERLAY: O,
  BATTERY: B,
} = ALARM_PERMISSION;
const ANDROID = [N, E, F, O, B];

/** This device's Android items, these ones still missing. */
const missing = (...ids: AlarmPermissionId[]) =>
  jest.mocked(readAlarmPermissions).mockResolvedValue(
    ANDROID.map((id): AlarmPermission => ({
      id,
      granted: !ids.includes(id),
      canRequestInApp: false,
    }))
  );

const t = i18n.t.bind(i18n);
const pageTitle = (id: AlarmPermissionId) => t(ALARM_PERMISSION_TITLE_KEY[id]);
const reportProblem = () =>
  screen.findByRole("button", { name: t("alarm.settings.reportProblem") });
const notNow = () => screen.queryByRole("button", { name: t("common.notNow") });
/** What a screen reader says for the hero, which reads as one. */
const heroLabel = (): string =>
  within(screen.getByTestId(ALARM_HUB_PART.HERO)).getAllByLabelText(/./)[0].props
    .accessibilityLabel;
/** `text` as a pattern that matches only itself. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const skippedRow = () =>
  screen.queryByRole("button", {
    name: new RegExp(`^${literal(t("alarm.hub.skipped.title"))}`),
  });
/** The list row that opens one alarm's page; its name starts with the title. */
const alarmRow = (title: string) =>
  screen.findByRole("button", {
    name: new RegExp(`^${literal(t("a11y.join", { first: title, second: "" }))}`),
  });
/** Now, `days` calendar days on; a clock change cannot move it a day. */
const daysFromNow = (days: number) => {
  const at = new Date();
  at.setDate(at.getDate() + days);
  return at;
};
/** Any emoji; a screen reader says each one by its long Unicode name. */
const EMOJI = /\p{Extended_Pictographic}/u;
/** Clock digits in either digit set, such as "1:05" or "١:٠٥". */
const CLOCK_DIGITS = /[0-9٠-٩]+:[0-9٠-٩]+/;

/** Two days out at 13:05 on the device's clock, an afternoon ring time. */
const afternoonRing = () => {
  const at = daysFromNow(2);
  at.setHours(13, 5, 0, 0);
  return at.getTime();
};

/** The ring time as the row should speak it, from the shared spoken clock. */
const spokenRing = (rings: number) => {
  const { use24HourTime, useWesternNumerals: western } = usePreferencesStore.getState();
  const locale = useAppStore.getState().locale;
  const day = new Date(rings).toLocaleDateString(i18n.language, { weekday: "long" });
  const time = spokenClockTime(
    new Date(rings),
    deviceTimeZone(),
    { locale, use24HourTime, western },
    t
  );
  return t("alarm.settings.firesAt", { day, time });
};

/** Runs `body` with the app in Arabic, then puts English back. */
const inArabic = async (western: boolean, body: () => Promise<void>) => {
  useAppStore.setState({ locale: AppLocale.AR });
  usePreferencesStore.setState({ use24HourTime: false, useWesternNumerals: western });
  await act(() => i18n.changeLanguage(AppLocale.AR));
  try {
    await body();
  } finally {
    useAppStore.setState({ locale: AppLocale.EN });
    await act(() => i18n.changeLanguage(AppLocale.EN));
  }
};

beforeEach(() => {
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  usePrayerTimesStore.setState({ usingDefaultLocation: false });
  useAlarmStore.setState({ scheduledAlarms: {} });
  useAlarmSettingsStore.setState(useAlarmSettingsStore.getInitialState());
  useAlarmStreakStore.setState({ streak: 0 });
  usePreferencesStore.setState(usePreferencesStore.getInitialState());
  // Every permission granted, so the screen draws its alarms.
  jest.mocked(readAlarmPermissions).mockReset().mockResolvedValue([]);
});

describe("Alarm settings city gate", () => {
  it("asks for the city first while the times are the default location's", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    missing(N);
    await renderScreen();

    expect(await screen.findByText(t("alarm.settings.cityNeeded.title"))).toBeTruthy();
    expect(screen.getByText(t("alarm.settings.cityNeeded.body"))).toBeTruthy();
    expect(screen.queryByText(pageTitle(N))).toBeNull();
    expect(screen.queryByTestId(ALARM_HUB_PART.GATE_PROGRESS)).toBeNull();
    expect(notNow()).toBeNull();
  });

  it("opens the location settings from its button", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    await renderScreen();

    const button = await screen.findByRole("button", {
      name: t("alarm.settings.cityNeeded.action"),
    });
    expect(button.props.accessibilityHint).toBe(t("a11y.today.locationHint"));
    await userEvent.press(button);

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.SETTINGS_LOCATION.href)
    );
  });

  it("opens the location settings from the button the CI flow taps", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    await renderScreen();

    await userEvent.press(await screen.findByTestId(E2E_ID.ALARM_CHOOSE_CITY));

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      normalizeRoutePath(BACK_DESTINATION.SETTINGS_LOCATION.href)
    );
  });

  it("gives way to the alarms once a city lands", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    await renderScreen();
    await screen.findByText(t("alarm.settings.cityNeeded.title"));

    await act(async () => usePrayerTimesStore.setState({ usingDefaultLocation: false }));

    expect(await reportProblem()).toBeTruthy();
    expect(screen.queryByText(t("alarm.settings.cityNeeded.title"))).toBeNull();
  });

  it("asks for the city until the stored place loads, then gives way", async () => {
    const held = holdHydration(useLocationStore);
    try {
      await renderScreen();
      expect(await screen.findByText(t("alarm.settings.cityNeeded.title"))).toBeTruthy();

      await act(async () => held.land());

      expect(await reportProblem()).toBeTruthy();
      expect(screen.queryByText(t("alarm.settings.cityNeeded.title"))).toBeNull();
    } finally {
      held.restore();
    }
  });

  // An armed alarm rings whatever the place reads, so the list shows it On.
  it("shows the alarms while one is armed at the default location's times", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    armFajr();
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    expect(fajr).toHaveAccessibleName(
      new RegExp(`^${literal(t("alarm.settings.fajrAlarm"))}, ${t("common.on")}\\. `)
    );
    expect(screen.queryByText(t("alarm.settings.cityNeeded.title"))).toBeNull();

    // Its page holds the switch that turns it off.
    await userEvent.press(fajr);
    expect(screen.getByTestId("pathname")).toHaveTextContent(
      `${BACK_DESTINATION.SETTINGS_ALARM.href}/${ALARM_TYPE.FAJR}`
    );
  });

  it("asks for the city first when only a rehearsal is armed", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    armFajr(true);
    await renderScreen();

    expect(await screen.findByText(t("alarm.settings.cityNeeded.title"))).toBeTruthy();
  });

  it("shows the permissions at a verified place", async () => {
    missing(E);
    await renderScreen();

    expect(await screen.findByText(pageTitle(E))).toBeTruthy();
    expect(screen.queryByText(t("alarm.settings.cityNeeded.title"))).toBeNull();
  });
});

describe("Alarm settings list", () => {
  // The badge's On or Off reaches a screen reader through the row's own name.
  it("names each alarm's status in its row", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    await renderScreen();

    expect(await alarmRow(t("alarm.settings.fajrAlarm"))).toHaveAccessibleName(
      new RegExp(`^${literal(t("alarm.settings.fajrAlarm"))}, ${t("common.on")}\\. `)
    );
    expect(await alarmRow(t("alarm.settings.fridayAlarm"))).toHaveAccessibleName(
      new RegExp(`^${literal(t("alarm.settings.fridayAlarm"))}, ${t("common.off")}\\. `)
    );
  });

  // A rehearsal a few seconds out is not when the alarm rings.
  it("gives the real alarm's ring time while a rehearsal is pending", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    const rings = daysFromNow(2).getTime();
    const rehearsal = fajrRecord("fajr-rehearsal", Date.now() + 30 * 1000, true);
    const real = fajrRecord("fajr-real", rings);
    useAlarmStore.setState({
      scheduledAlarms: { [rehearsal.alarmId]: rehearsal, [real.alarmId]: real },
    });
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    const weekday = new Date(rings).toLocaleDateString(i18n.language, { weekday: "long" });
    expect(within(fajr).getByText(new RegExp(weekday))).toBeTruthy();
    expect(within(fajr).queryByText(new RegExp(t("alarm.settings.today")))).toBeNull();
  });

  // The row draws its name, one summary and a trailing time; the name reads all.
  it("speaks every line the row draws, in reading order", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    const rings = daysFromNow(2).getTime();
    const real = fajrRecord("fajr-real", rings);
    useAlarmStore.setState({ scheduledAlarms: { [real.alarmId]: real } });
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    const weekday = new Date(rings).toLocaleDateString(i18n.language, { weekday: "long" });
    expect(within(fajr).getByTestId(ALARM_HUB_PART.RING_DAY)).toHaveTextContent(weekday);
    expect(within(fajr).getByTestId(ALARM_HUB_PART.RING_TIME)).toHaveTextContent(CLOCK_DIGITS);
    expect(within(fajr).queryByText(t("alarm.settings.fajrDescription"))).toBeNull();
    const [title, summary] = within(fajr)
      .getAllByText(/./)
      .map((node) => String(node.props.children));
    expect(title).toBe(t("alarm.settings.fajrAlarm"));
    expect(fajr).toHaveAccessibleName(
      [`${title}, ${t("common.on")}`, summary, spokenRing(rings)].join(". ")
    );
  });

  it("marks an alarm that is off with Off and no time", async () => {
    await renderScreen();

    const friday = await alarmRow(t("alarm.settings.fridayAlarm"));
    expect(within(friday).getByTestId(ALARM_HUB_PART.ROW_STATE)).toHaveTextContent(t("common.off"));
    expect(within(friday).queryByTestId(ALARM_HUB_PART.RING_TIME)).toBeNull();
  });

  // A ring that has passed stays stored until it is finished.
  it("gives the next ring to come, past one still stored", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    const rings = daysFromNow(2).getTime();
    const passed = fajrRecord("fajr-passed", Date.now() - 60 * 1000);
    const next = fajrRecord("fajr-next", rings);
    useAlarmStore.setState({ scheduledAlarms: { [passed.alarmId]: passed, [next.alarmId]: next } });
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    const weekday = new Date(rings).toLocaleDateString(i18n.language, { weekday: "long" });
    expect(within(fajr).getByTestId(ALARM_HUB_PART.RING_DAY)).toHaveTextContent(weekday);
    const hero = screen.getByTestId(ALARM_HUB_PART.HERO);
    expect(within(hero).getByTestId(ALARM_HUB_PART.RING_LINE)).toHaveTextContent(
      new RegExp(weekday)
    );
  });

  it("keeps a passed, unfinished alarm On, with no ring time", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    const passed = fajrRecord("fajr-passed", Date.now() - 60 * 1000);
    useAlarmStore.setState({ scheduledAlarms: { [passed.alarmId]: passed } });
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    expect(within(fajr).getByTestId(ALARM_HUB_PART.ROW_STATE)).toHaveTextContent(t("common.on"));
    expect(within(fajr).queryByTestId(ALARM_HUB_PART.RING_TIME)).toBeNull();
    const hero = screen.getByTestId(ALARM_HUB_PART.HERO);
    expect(within(hero).getByText(t("alarm.hub.hero.onTitle"))).toBeTruthy();
  });

  // The summary reads the task stack, which the legacy challenge cannot name.
  it("sums up the wake-up tasks the alarm holds", async () => {
    const settings = useAlarmSettingsStore.getState();
    settings.setEnabled(ALARM_TYPE.FAJR, true);
    settings.updateSettings(ALARM_TYPE.FAJR, { tasks: [wakeTaskFor([], WAKE_TASK_ID.PATTERN)] });
    settings.updateSettings(ALARM_TYPE.FRIDAY, {
      tasks: [{ id: WAKE_TASK_ID.TAP }, { id: WAKE_TASK_ID.PRAYERS }],
    });
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    const friday = await alarmRow(t("alarm.settings.fridayAlarm"));
    const pattern = t(WAKE_TASK_NAME_KEY[WAKE_TASK_ID.PATTERN]);
    expect(within(fajr).getByText(new RegExp(`^${literal(pattern)} · `))).toBeTruthy();
    expect(
      within(friday).getByText(new RegExp(`^${t("alarm.task.count", { count: 2 })} · `))
    ).toBeTruthy();
  });

  // A screen reader says 🌅 as "sunrise", which is also a prayer time here.
  it("shows the streak in the hero and speaks it without its emoji", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    useAlarmStreakStore.setState({ streak: 3 });
    armFajr();
    await renderScreen();

    const hero = await screen.findByTestId(ALARM_HUB_PART.HERO);
    expect(within(hero).getByText(t("alarm.settings.streakStat", { count: 3 }))).toBeTruthy();
    expect(heroLabel()).toContain(t("a11y.alarm.streak", { count: 3 }));
    expect(heroLabel()).not.toMatch(EMOJI);
    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    expect(within(fajr).queryByText(t("alarm.settings.streakStat", { count: 3 }))).toBeNull();
  });

  // Arabic speech reads "م" as its own period word, so the time is in words.
  it("speaks an afternoon ring time in words in Arabic", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    const rings = afternoonRing();
    const real = fajrRecord("fajr-real", rings);
    useAlarmStore.setState({ scheduledAlarms: { [real.alarmId]: real } });

    await inArabic(false, async () => {
      await renderScreen();

      const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
      expect(within(fajr).getByText(/١:٠٥ م/)).toBeTruthy();
      expect(fajr).toHaveAccessibleName(new RegExp(`${literal(spokenRing(rings))}$`));
      expect(fajr).toHaveAccessibleName(/الواحدة و٥ دقائق ظهرًا$/);
      expect(fajr).not.toHaveAccessibleName(CLOCK_DIGITS);
    });
  });

  it("draws the ring time in the digits the reader chose", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    const real = fajrRecord("fajr-real", afternoonRing());
    useAlarmStore.setState({ scheduledAlarms: { [real.alarmId]: real } });

    await inArabic(true, async () => {
      await renderScreen();

      const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
      expect(within(fajr).getByText(/1:05 م/)).toBeTruthy();
      expect(within(fajr).queryByText(/١:٠٥/)).toBeNull();
    });
  });

  it("says that each row opens its alarm's page", async () => {
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    expect(fajr.props.accessibilityHint).toBe(
      t("a11y.opens", { name: t("alarm.settings.fajrAlarm") })
    );
  });

  // A row left without `selected` draws and reads as it always has.
  it("draws a row with no selected prop as an unselected row", async () => {
    const title = t("alarm.settings.fajrAlarm");
    await render(
      <ThemeProvider>
        <AlarmHubRow
          type={ALARM_TYPE.FAJR}
          icon={AlarmClock}
          title={title}
          summary="summary"
          on={false}
          onPress={jest.fn()}
        />
      </ThemeProvider>
    );

    const row = screen.getByRole("button");
    expect(row.props.accessibilityState).toEqual({ disabled: false });
    expect(row.props.accessibilityHint).toBe(t("a11y.opens", { name: title }));
    expect(row).toHaveStyle({ backgroundColor: "transparent" });
    expect(screen.queryByTestId(LIST_ROW_PART.SELECTED)).toBeNull();
    expect(screen.getByTestId(ALARM_HUB_PART.ROW_STATE)).toHaveTextContent(t("common.off"));
  });

  // A one-day streak is not drawn, so the hero's name ends at the ring time.
  it("leaves out a streak the hero does not draw", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    useAlarmStreakStore.setState({ streak: 1 });
    const rings = daysFromNow(2).getTime();
    const real = fajrRecord("fajr-real", rings);
    useAlarmStore.setState({ scheduledAlarms: { [real.alarmId]: real } });
    await renderScreen();

    await screen.findByTestId(ALARM_HUB_PART.HERO);
    expect(heroLabel()).toContain(spokenRing(rings));
    expect(heroLabel()).not.toContain(t("a11y.alarm.streak", { count: 1 }));
  });

  it("gives no ring time when only a rehearsal is pending", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    armFajr(true);
    await renderScreen();

    const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
    expect(within(fajr).queryByText(new RegExp(t("alarm.settings.today")))).toBeNull();
    expect(screen.getByText(t("alarm.hub.hero.onTitle"))).toBeTruthy();
  });
});

describe("Alarm settings hero", () => {
  it("leads with the next Fajr ring time once the alarm is armed", async () => {
    useAlarmSettingsStore.getState().setEnabled(ALARM_TYPE.FAJR, true);
    const rings = afternoonRing();
    const real = fajrRecord("fajr-real", rings);
    useAlarmStore.setState({ scheduledAlarms: { [real.alarmId]: real } });
    await renderScreen();

    const hero = await screen.findByTestId(ALARM_HUB_PART.HERO);
    expect(within(hero).getByText(t("alarm.hub.hero.readyTitle"))).toBeTruthy();
    expect(within(hero).getByText(t("alarm.hub.hero.ready"))).toBeTruthy();
    expect(within(hero).getByText(t("alarm.hub.hero.rings"))).toBeTruthy();
    expect(within(hero).getByText(CLOCK_DIGITS)).toBeTruthy();
    // Read in drawn order, and the note's full stop is not doubled.
    const head = t("a11y.sentences", {
      first: t("alarm.hub.hero.readyTitle"),
      second: t("alarm.hub.hero.follows"),
    });
    const ringLine = t("a11y.join", {
      first: t("alarm.hub.hero.rings"),
      second: spokenRing(rings),
    });
    expect(heroLabel()).toBe(`${head} ${ringLine}`);
  });

  it("says the Fajr alarm is off, with no time", async () => {
    await renderScreen();

    const hero = await screen.findByTestId(ALARM_HUB_PART.HERO);
    expect(within(hero).getByText(t("alarm.hub.hero.offTitle"))).toBeTruthy();
    expect(within(hero).queryByText(t("alarm.hub.hero.rings"))).toBeNull();
    expect(within(hero).getByText(t("common.off"))).toBeTruthy();
  });
});

describe("Alarm settings device check", () => {
  it("confirms the device is ready when every permission is granted", async () => {
    missing();
    await renderScreen();

    expect(await screen.findByTestId(ALARM_HUB_PART.DEVICE_READY)).toBeTruthy();
    expect(screen.getByText(t("alarm.hub.deviceReady.title"))).toBeTruthy();
    expect(skippedRow()).toBeNull();
  });

  // No permissions to read means the device cannot ring alarms at all.
  it("claims nothing when the device reports no alarm permissions", async () => {
    await renderScreen();
    await reportProblem();

    expect(screen.queryByTestId(ALARM_HUB_PART.DEVICE_READY)).toBeNull();
    expect(skippedRow()).toBeNull();
  });

  it("offers the skipped settings again in place of the confirmation", async () => {
    missing(O);
    await renderScreen();
    await screen.findByText(pageTitle(O));
    await userEvent.press(notNow()!);

    await reportProblem();
    expect(screen.queryByTestId(ALARM_HUB_PART.DEVICE_READY)).toBeNull();
    const row = skippedRow()!;
    expect(row.props.accessibilityHint).toBe(t("a11y.alarm.skippedHint"));
    await userEvent.press(row);

    expect(screen.getByText(pageTitle(O))).toBeTruthy();
  });
});

describe("Alarm settings permission gate", () => {
  it("keeps the newer permission read when an older prompt refresh finishes last", async () => {
    const before = [{ id: E, granted: false, canRequestInApp: false }];
    const after = [{ id: N, granted: false, canRequestInApp: false }];
    const stale = later<AlarmPermission[]>();
    jest
      .mocked(readAlarmPermissions)
      .mockResolvedValueOnce(before)
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValue(after);
    await renderScreen();
    await screen.findByText(pageTitle(E));
    const button = screen.getByRole("button", { name: t("alarm.permission.openSettings") });
    await userEvent.press(button);
    await userEvent.press(button);
    await screen.findByText(pageTitle(N));

    await act(() => stale.release(before));
    expect(screen.queryByText(pageTitle(E))).toBeNull();
    expect(screen.getByText(pageTitle(N))).toBeOnTheScreen();
  });

  it.each([true, false])(
    "ignores a closed hub's prompt refresh (read started: %s)",
    async (started) => {
      const before = [{ id: E, granted: false, canRequestInApp: false }];
      const after = [{ id: N, granted: false, canRequestInApp: false }];
      const read = jest.mocked(readAlarmPermissions).mockResolvedValue(before);
      const prompt = later<void>();
      const stale = later<AlarmPermission[]>();
      jest.mocked(requestAlarmPermission).mockReturnValueOnce(prompt.promise);
      await renderScreen();
      await screen.findByText(pageTitle(E));
      await userEvent.press(
        screen.getByRole("button", { name: t("alarm.permission.openSettings") })
      );

      if (started) {
        read.mockReturnValueOnce(stale.promise);
        await act(() => prompt.release());
        expect(read).toHaveBeenCalledTimes(2);
      }

      await screen.unmount();
      read.mockResolvedValue(after);
      await renderScreen();
      await screen.findByText(pageTitle(N));
      const reads = read.mock.calls.length;

      if (started) await act(() => stale.release(before));
      else await act(() => prompt.release());

      expect(read).toHaveBeenCalledTimes(reads);
      expect(screen.queryByText(pageTitle(E))).toBeNull();
      expect(screen.getByText(pageTitle(N))).toBeOnTheScreen();
    }
  );

  it("blocks on a missing needed item, with no way past it", async () => {
    missing(E, F);
    await renderScreen();

    expect(await screen.findByText(pageTitle(E))).toBeTruthy();
    expect(screen.getByRole("button", { name: t("alarm.permission.openSettings") })).toBeTruthy();
    expect(notNow()).toBeNull();
  });

  it("offers Not now on a missing improvement, which shows the next one", async () => {
    missing(F, B);
    await renderScreen();

    expect(await screen.findByText(pageTitle(F))).toBeTruthy();
    const done = t("a11y.alarm.setupProgress", { granted: 3, total: 5 });
    expect(screen.getByLabelText(done)).toBeTruthy();
    await userEvent.press(notNow()!);

    // A passed item is not done, so the bar holds at the granted count.
    expect(screen.getByText(pageTitle(B))).toBeTruthy();
    const progress = screen.getByLabelText(done);
    expect(progress).toBe(screen.getByTestId(ALARM_HUB_PART.GATE_PROGRESS));
    expect(progress.props.accessibilityValue).toEqual({ min: 0, max: 5, now: 3 });
  });

  it("draws no progress for a lone missing permission page", async () => {
    jest
      .mocked(readAlarmPermissions)
      .mockResolvedValue([{ id: E, granted: false, canRequestInApp: false }]);
    await renderScreen();
    await screen.findByText(pageTitle(E));

    expect(screen.queryByTestId(ALARM_HUB_PART.GATE_PROGRESS)).toBeNull();
  });

  it("shows the alarms once every missing improvement is passed", async () => {
    missing(O);
    await renderScreen();
    await screen.findByText(pageTitle(O));

    await userEvent.press(notNow()!);

    expect(await reportProblem()).toBeTruthy();
  });

  it("names both buttons by their visible words", async () => {
    missing(F);
    await renderScreen();
    await screen.findByText(pageTitle(F));

    for (const name of [t("alarm.permission.openSettings"), t("common.notNow")]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveTextContent(name);
    }
  });
});

describe("Alarm settings report row", () => {
  it("opens Send feedback on a bug about the alarms", async () => {
    await renderScreen();
    await userEvent.press(await reportProblem());

    expect(await screen.findByTestId("pathname")).toBeOnTheScreen();
    expect(screen).toHavePathname(BACK_DESTINATION.SETTINGS_FEEDBACK.href);
    expect(screen).toHaveSearchParams({ type: Report.BUG, area: FEEDBACK_AREA.ALARMS });
  });
});

describe("Alarm settings custom sounds", () => {
  // The user's own sounds live in every sound list, not behind a hub row.
  it("has no custom sounds row", async () => {
    await renderScreen();
    await screen.findByRole("button", { name: i18n.t("alarm.settings.reportProblem") });

    expect(customSounds()).toBeNull();
  });
});

describe("Alarm settings on a wide window", () => {
  const WIDE = { width: 1210, height: 834 };
  const windows = [
    { width: 375, height: 812 },
    { width: 674, height: 841 },
    { width: 841, height: 674 },
    { width: 951, height: 669 },
    WIDE,
  ].flatMap((window) =>
    [false, true].map((isRTL) => ({
      ...window,
      isRTL,
      two:
        paneLayout({ width: window.width, insets: { left: 0, right: 0 }, textScale: 1 }).panes ===
        PANES.TWO,
    }))
  );

  /** The hub in the app's root stack, as a deep link opens it. */
  const renderInRoot = (isRTL = false) =>
    renderRouter(
      {
        _layout: () => (
          <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
        ),
        [BACK_DESTINATION.SETTINGS_ALARM.route]: () => <AlarmSettings />,
        [BACK_DESTINATION.SETTINGS_LOCATION.route]: () => <Pathname />,
        [ALARM_SETTINGS_ROUTE]: () => <AlarmTypeSettingsScreen />,
      },
      {
        initialUrl: BACK_DESTINATION.SETTINGS_ALARM.href as string,
        wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
      }
    );

  /** Only the hub shows: one pane across the window and no prompt. */
  const expectAlone = () => {
    const panes = [PANE_PART.START, PANE_PART.END].flatMap((id) => screen.queryAllByTestId(id));
    expect(panes).toHaveLength(1);
    expect(screen.queryByTestId(ALARMS_FIRST)).toBeNull();
  };

  afterEach(async () => {
    await setWindow(PHONE);
  });

  it.each(windows)(
    "puts the prompt beside the alarms where two panes fit: $width x $height, RTL $isRTL",
    async ({ width, height, isRTL, two }) => {
      await setWindow({ width, height });
      await renderInRoot(isRTL);

      const fajr = await alarmRow(t("alarm.settings.fajrAlarm"));
      if (two) {
        expect(
          within(screen.getByTestId(PANE_PART.START)).getByRole("button", {
            name: fajr.props.accessibilityLabel,
          })
        ).toBeOnTheScreen();
        expect(
          within(screen.getByTestId(PANE_PART.END)).getByTestId(ALARMS_FIRST)
        ).toHaveTextContent(t("alarm.hub.choose"));
      } else {
        expectAlone();
      }
    }
  );

  it("keeps the city page alone on a wide window, then gives way to the alarms", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    await setWindow(WIDE);
    await renderInRoot();

    expect(await screen.findByText(t("alarm.settings.cityNeeded.title"))).toBeOnTheScreen();
    expectAlone();

    await act(async () => usePrayerTimesStore.setState({ usingDefaultLocation: false }));

    expect(await screen.findByTestId(ALARMS_FIRST)).toBeOnTheScreen();
  });

  it("keeps a permission page alone on a wide window", async () => {
    missing(N);
    await setWindow(WIDE);
    await renderInRoot();

    expect(await screen.findByText(pageTitle(N))).toBeOnTheScreen();
    expectAlone();
  });

  it("keeps the permission read alone on a wide window", async () => {
    jest.mocked(readAlarmPermissions).mockReturnValue(new Promise(() => {}));
    await setWindow(WIDE);
    await renderInRoot();

    expect(screen.getByRole("header", { name: t("alarm.settings.title") })).toBeOnTheScreen();
    expectAlone();
  });

  it("opens an alarm in the page pane from its row, the alarms beside it", async () => {
    useAlarmGuideStore.setState({ hasSeenGuide: true });
    await setWindow(WIDE);
    await renderInRoot();

    await userEvent.press(await alarmRow(t("alarm.settings.fridayAlarm")));

    expect(screen).toHavePathname(`${BACK_DESTINATION.SETTINGS_ALARM.href}/${ALARM_TYPE.FRIDAY}`);
    expect(
      within(screen.getByTestId(PANE_PART.END)).getByRole("header", {
        name: t("alarm.settings.fridayAlarm"),
      })
    ).toBeOnTheScreen();
    expect(
      within(screen.getByTestId(PANE_PART.START)).getByRole("button", {
        name: (await alarmRow(t("alarm.settings.fajrAlarm"))).props.accessibilityLabel,
      })
    ).toBeOnTheScreen();
  });
});

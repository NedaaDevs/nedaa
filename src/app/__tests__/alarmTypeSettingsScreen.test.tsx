// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import AlarmTypeSettingsScreen from "@/app/settings/alarm/[type]";
import AlarmSettings from "@/app/settings/alarm";
import { AccessibilityInfo, ScrollView, Text } from "react-native";
import { router, Stack, useLocalSearchParams, usePathname } from "expo-router";
import { act, fireEvent, renderHook, userEvent } from "@testing-library/react-native";
import { renderRouter, screen, within } from "expo-router/testing-library";

import {
  ALARM_PERMISSION,
  ALARM_PERMISSION_TITLE_KEY,
  ALARM_SETTINGS_ROUTE,
  ALARM_TYPE,
  PREVIEW_ALARM_SECONDS,
  type AlarmPermissionId,
} from "@/constants/Alarm";
import { rootScreenLayout, screenTopEdgeId } from "@/components/navigation/screen-edge";
import { PANE_PART } from "@/components/ui/pane-pair";
import { SIDE_RAIL_PART } from "@/components/ui/side-rail";
import { SKY_PART } from "@/components/ui/sky-background";
import { ALARM_GUIDE_CARDS, ALARM_TASK_SECTION_TEST_ID } from "@/constants/AlarmGuide";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { E2E_ID } from "@/constants/E2E";
import { PANES } from "@/constants/Panes";
import { WAKE_TASK_ID } from "@/constants/WakeTask";
import { TASK_TRIAL_PARAM, TASK_TRIAL_PATH } from "@/constants/WakeTaskShell";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { AppDirection } from "@/enums/app";
import { useStatusBarFade } from "@/hooks/useStatusBarFade";
import i18n from "@/localization/i18n";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmGuideStore } from "@/stores/alarmGuide";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { APP_STATE } from "@/constants/AppState";
import { captureAppState, emitAppState } from "@/test-helpers/appStateMock";
import { armFajr } from "@/test-helpers/armedAlarm";
import { later } from "@/test-helpers/promises";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import { readAlarmPermissions, type AlarmPermission } from "@/utils/alarmPermissions";
import { schedulePreviewAlarm } from "@/utils/alarmScheduler";
import { paneLayout } from "@/utils/paneLayout";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));
// The alarm's own sections have their own tests; here they draw nothing.
jest.mock("@/components/alarm", () => {
  const { createElement } = jest.requireActual("react");
  const { Pressable } = jest.requireActual("react-native");
  const none = () => null;
  return {
    SoundPicker: none,
    VolumeSlider: none,
    // Tries one task, so a test can follow where a trial opens.
    TaskPicker: ({ onTry }: { onTry: (target: string) => void }) =>
      createElement(Pressable, {
        accessibilityRole: "button",
        accessibilityLabel: mockTryLabel,
        onPress: () => onTry(jest.requireActual("@/constants/WakeTask").WAKE_TASK_ID.MATH),
      }),
    GentleWakeUpSettings: none,
    VibrationSettings: none,
    SnoozeSettings: none,
    TimingSettings: none,
    EmergencyQuietSettings: none,
  };
});
const mockTryLabel = "try math";
jest.mock("@/utils/alarmScheduler", () => ({
  ...jest.requireActual("@/utils/alarmScheduler"),
  schedulePreviewAlarm: jest.fn(),
}));
jest.mock("@/utils/alarmPermissions", () => ({
  ...jest.requireActual("@/utils/alarmPermissions"),
  readAlarmPermissions: jest.fn(),
}));

const mockSetEnabled = jest.fn(async (_enabled: boolean) => {});
jest.mock("@/hooks/useAlarmTypeSettings", () => {
  const { useAlarmSettingsStore } = jest.requireActual("@/stores/alarmSettings");
  return {
    useAlarmTypeSettings: (type: string) => ({
      settings: useAlarmSettingsStore((state: Record<string, unknown>) => state[type]),
      update: () => {},
      setEnabled: (enabled: boolean) => mockSetEnabled(enabled),
    }),
  };
});

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;
/** The trial route, showing the params it was opened with. */
const TrialParams = () => {
  const params = useLocalSearchParams();
  return <Text testID="trial">{JSON.stringify(params)}</Text>;
};

// A stack, as in the app, so a pushed screen covers this one instead of replacing it.
/** The screen, drawn under a status bar `insetTop` tall, or padded below it. */
const renderScreen = (insetTop: number | null = null) =>
  renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      [ALARM_SETTINGS_ROUTE]: () => <AlarmTypeSettingsScreen />,
      [BACK_DESTINATION.SETTINGS_ALARM.route]: () => <Pathname />,
      [TASK_TRIAL_PATH.slice(1)]: () => <TrialParams />,
    },
    {
      initialUrl: `${BACK_DESTINATION.SETTINGS_ALARM.href}/${ALARM_TYPE.FAJR}`,
      wrapper: ({ children }) => (
        <ThemeProvider>
          <UnderStatusBarContext value={insetTop}>{children}</UnderStatusBarContext>
        </ThemeProvider>
      ),
    }
  );

/** Where the fade ends under a bar `insetTop` tall; call before a render. */
const fadeEndUnder = async (insetTop: number) => {
  const { result } = await renderHook(useStatusBarFade, {
    wrapper: ({ children }) => (
      <UnderStatusBarContext value={insetTop}>{children}</UnderStatusBarContext>
    ),
  });
  const fade = result.current;
  return fade ? fade.hidden + fade.ramp : 0;
};

const {
  NOTIFICATIONS: N,
  EXACT_ALARM: E,
  FULL_SCREEN: F,
  OVERLAY: O,
  BATTERY: B,
} = ALARM_PERMISSION;
/** An Android device's items, these ones still missing. */
const missing = (...ids: AlarmPermissionId[]) =>
  jest.mocked(readAlarmPermissions).mockResolvedValue(
    [N, E, F, O, B].map((id): AlarmPermission => ({
      id,
      granted: !ids.includes(id),
      canRequestInApp: false,
    }))
  );

const enableSwitch = () =>
  screen.findByRole("switch", { name: i18n.t("alarm.settings.enableAlarm") });
// The row is the switch; a press flips it.
const flip = (toggle: Parameters<typeof userEvent.press>[0]) => userEvent.press(toggle);
const turnOn = async () => flip(await enableSwitch());

/** The switch, turned on: the alarm stays off, at the alarm gate. */
const expectGate = async () => {
  await renderScreen();

  await turnOn();

  expect(mockSetEnabled).not.toHaveBeenCalled();
  expect(screen.getByTestId("pathname")).toHaveTextContent(
    normalizeRoutePath(BACK_DESTINATION.SETTINGS_ALARM.href)
  );
};

beforeEach(() => {
  mockSetEnabled.mockClear();
  jest.mocked(readAlarmPermissions).mockReset();
  missing();
  usePrayerTimesStore.setState({ usingDefaultLocation: false });
  useAlarmSettingsStore.setState(useAlarmSettingsStore.getInitialState());
  useAlarmStore.setState({ scheduledAlarms: {} });
  // The guide opens by itself on a first visit; these suites are past it.
  useAlarmGuideStore.setState({ hasSeenGuide: true });
});

describe("the alarm's own switch", () => {
  // The alarm would ring at the default location's times, not the user's.
  it("opens the alarm gate at the default location's times", async () => {
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    await expectGate();
    expect(readAlarmPermissions).not.toHaveBeenCalled();
  });

  it("opens the alarm gate while a needed item is missing", async () => {
    missing(N);
    await expectGate();
  });

  it("opens the alarm gate when the permission read fails", async () => {
    jest.mocked(readAlarmPermissions).mockRejectedValue(new Error("alarm module down"));
    await expectGate();
  });

  it("turns the alarm on with only improvements missing", async () => {
    missing(F, O, B);
    await renderScreen();

    await turnOn();

    expect(mockSetEnabled).toHaveBeenCalledWith(true);
  });

  it("ignores a second flip while the first check is still reading", async () => {
    const read = later<AlarmPermission[]>();
    jest.mocked(readAlarmPermissions).mockReturnValueOnce(read.promise);
    await renderScreen();
    const toggle = await enableSwitch();

    await flip(toggle);
    await flip(toggle);
    await act(async () => read.release([]));

    expect(readAlarmPermissions).toHaveBeenCalledTimes(1);
    expect(mockSetEnabled).not.toHaveBeenCalled();
  });

  it("turns the alarm off without a check", async () => {
    missing(E);
    useAlarmSettingsStore.setState({
      [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
    });
    await renderScreen();

    const toggle = await enableSwitch();
    await flip(toggle);

    expect(mockSetEnabled).toHaveBeenCalledWith(false);
    expect(readAlarmPermissions).not.toHaveBeenCalled();
  });

  // An armed alarm rings whatever the place reads, so the switch reads On.
  it("reads On while armed at the default location's times, and turns off", async () => {
    useAlarmSettingsStore.setState({
      [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
    });
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    armFajr();
    await renderScreen();

    const toggle = await enableSwitch();
    expect(toggle).toBeChecked();
    await flip(toggle);

    expect(mockSetEnabled).toHaveBeenCalledWith(false);
    expect(readAlarmPermissions).not.toHaveBeenCalled();
    expect(screen.queryByTestId("pathname")).toBeNull();
  });

  // The stored switch is the user's choice; the shown one, whether it can ring.
  it("reads Off at the default location's times, and On once a city lands", async () => {
    useAlarmSettingsStore.setState({
      [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
    });
    usePrayerTimesStore.setState({ usingDefaultLocation: true });
    await renderScreen();

    expect(await enableSwitch()).not.toBeChecked();

    await act(async () => usePrayerTimesStore.setState({ usingDefaultLocation: false }));
    expect(await enableSwitch()).toBeChecked();
    expect(useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR].enabled).toBe(true);
  });
});

describe("the alarm's sections", () => {
  const t = i18n.t.bind(i18n);
  const showSections = async () => {
    useAlarmSettingsStore.setState({
      [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
    });
    armFajr();
    await renderScreen();
  };

  it("titles each section as a header, the wake-up task among them", async () => {
    await showSections();

    expect(await screen.findByRole("header", { name: t("alarm.task.picker") })).toBeVisible();
    expect(screen.getByRole("header", { name: t("alarm.settings.sound") })).toBeVisible();
  });

  it("opens a trial of a task with the alarm's type", async () => {
    await showSections();

    await userEvent.press(await screen.findByRole("button", { name: mockTryLabel }));

    expect(JSON.parse(String(screen.getByTestId("trial").props.children))).toEqual({
      [TASK_TRIAL_PARAM.ALARM_TYPE]: ALARM_TYPE.FAJR,
      [TASK_TRIAL_PARAM.TASK]: WAKE_TASK_ID.MATH,
    });
  });

  it("keeps the preview button's name while it shows a failure", async () => {
    jest.mocked(schedulePreviewAlarm).mockResolvedValueOnce(null);
    await showSections();
    const name = t("a11y.alarm.previewAlarm", { seconds: PREVIEW_ALARM_SECONDS });

    await userEvent.press(await screen.findByRole("button", { name }));

    const button = screen.getByRole("button", { name });
    expect(within(button).getByText(t("alarm.settings.previewAlarmFailed"))).toBeVisible();
  });
});

describe("the alarm guide", () => {
  const t = i18n.t.bind(i18n);
  const total = ALARM_GUIDE_CARDS.length;
  const firstCard = () =>
    t("a11y.sentences", {
      first: t("a11y.alarm.guide.place", { at: 1, total }),
      second: t("alarm.guide.alarm.title"),
    });
  const guideHeading = () => screen.queryByRole("header", { name: firstCard() });
  const press = async (name: string) =>
    userEvent.press(await screen.findByRole("button", { name }));
  const alarmOn = () =>
    useAlarmSettingsStore.setState({
      [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
    });

  it("opens by itself on a first visit, at its first card", async () => {
    useAlarmGuideStore.setState({ hasSeenGuide: false });
    await renderScreen();

    expect(await screen.findByRole("header", { name: firstCard() })).toBeOnTheScreen();
  });

  it("counts Skip as seen, so it does not open by itself again", async () => {
    useAlarmGuideStore.setState({ hasSeenGuide: false });
    await renderScreen();

    await press(t("alarm.guide.skip"));

    expect(guideHeading()).toBeNull();
    expect(useAlarmGuideStore.getState().hasSeenGuide).toBe(true);
  });

  it("stays closed once seen", async () => {
    await renderScreen();

    expect(await screen.findByRole("button", { name: t("alarm.guide.row") })).toBeOnTheScreen();
    expect(guideHeading()).toBeNull();
  });

  it("opens again from its row, at the first card, with the alarm off", async () => {
    await renderScreen();

    await press(t("alarm.guide.row"));
    await press(t("alarm.guide.next"));
    await press(t("alarm.guide.skip"));
    await press(t("alarm.guide.row"));

    expect(guideHeading()).toBeOnTheScreen();
  });

  it("names where its row leads", async () => {
    await renderScreen();

    expect(await screen.findByRole("button", { name: t("alarm.guide.row") })).toHaveProp(
      "accessibilityHint",
      t("a11y.alarm.guide.rowHint")
    );
  });

  // The alarm screen and the trial are pushed over this one.
  it("closes, as seen, when a screen opens over it", async () => {
    useAlarmGuideStore.setState({ hasSeenGuide: false });
    await renderScreen();
    expect(await screen.findByRole("header", { name: firstCard() })).toBeOnTheScreen();

    await act(async () => router.push(TASK_TRIAL_PATH));

    expect(screen.queryByRole("header", { name: firstCard(), hidden: true })).toBeNull();
    expect(useAlarmGuideStore.getState().hasSeenGuide).toBe(true);
  });

  const INSET_TOP = 59;

  /** Lays the task section out at `sectionY`, then pages to the last card. */
  const tryTaskWithSectionAt = async (sectionY: number) => {
    alarmOn();
    armFajr();
    await renderScreen(INSET_TOP);
    await fireEvent(screen.getByTestId(ALARM_TASK_SECTION_TEST_ID), "layout", {
      nativeEvent: { layout: { x: 0, y: sectionY, width: 390, height: 400 } },
    });
    await press(t("alarm.guide.row"));
    for (let card = 1; card < total; card += 1) await press(t("alarm.guide.next"));
  };

  it("closes from its last card onto the wake-up task section, below the fade", async () => {
    const SECTION_Y = 640;
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    const fadeEnd = await fadeEndUnder(INSET_TOP);
    await tryTaskWithSectionAt(SECTION_Y);
    focus.mockClear();
    await press(t("alarm.guide.tryTask"));

    expect(guideHeading()).toBeNull();
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: SECTION_Y - fadeEnd }));
    expect(screen.getByRole("header", { name: t("alarm.task.picker") })).toBeVisible();
    // The mocked Text's instance, read by its props; a full diff would hang.
    const [target, event] = focus.mock.lastCall ?? [];
    const props: unknown = target ? Reflect.get(target, "props") : undefined;
    expect(props).toMatchObject({ accessibilityRole: "header", children: t("alarm.task.picker") });
    expect(event).toBe("focus");
    scrollTo.mockRestore();
    focus.mockRestore();
  });

  it("scrolls no higher than the top for a section inside the fade", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    await tryTaskWithSectionAt((await fadeEndUnder(INSET_TOP)) / 2);
    await press(t("alarm.guide.tryTask"));

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 0 }));
    scrollTo.mockRestore();
  });

  it("can be skipped by a flow that does not read it", async () => {
    useAlarmGuideStore.setState({ hasSeenGuide: false });
    await renderScreen();

    await fireEvent.press(await screen.findByTestId(E2E_ID.ALARM_GUIDE_SKIP));

    expect(guideHeading()).toBeNull();
  });

  it("offers no task to try while the alarm is off", async () => {
    await renderScreen();

    await press(t("alarm.guide.row"));
    for (let card = 1; card < total; card += 1) await press(t("alarm.guide.next"));

    expect(screen.queryByRole("button", { name: t("alarm.guide.tryTask") })).toBeNull();
    expect(screen.getByRole("button", { name: t("alarm.guide.done") })).toBeOnTheScreen();
  });
});

describe("the editor beside the alarm list", () => {
  const t = i18n.t.bind(i18n);
  const { SETTINGS_ALARM } = BACK_DESTINATION;
  const WIDE = { width: 1210, height: 834 };
  /** The windows this piece is driven on, each in both directions. */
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

  const OPENER = "index";
  const editorHref = (type: string) => `${SETTINGS_ALARM.href}/${type}` as const;

  /** The app's root stack: an opener, the hub and the editor. */
  const renderApp = (initialUrl: string, isRTL = false) =>
    renderRouter(
      {
        _layout: () => (
          <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
        ),
        [OPENER]: () => <Text>{OPENER}</Text>,
        [SETTINGS_ALARM.route]: () => <AlarmSettings />,
        [ALARM_SETTINGS_ROUTE]: () => <AlarmTypeSettingsScreen />,
        [BACK_DESTINATION.SETTINGS_FEEDBACK.route]: () => <Pathname />,
      },
      {
        initialUrl,
        wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
      }
    );
  /** The editor alone, as a deep link opens it. */
  const renderInRoot = (type: string = ALARM_TYPE.FAJR, isRTL = false) =>
    renderApp(editorHref(type), isRTL);

  const stackOf = (app: Awaited<ReturnType<typeof renderApp>>) =>
    app.getRouterState()?.routes[0]?.state?.routes.map(({ name, params }) => ({ name, params }));
  const namesOf = (app: Awaited<ReturnType<typeof renderApp>>) =>
    stackOf(app)?.map(({ name }) => name);
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rowName = (titleKey: string) =>
    new RegExp(`^${literal(t("a11y.join", { first: t(titleKey), second: "" }))}`);
  const start = () => within(screen.getByTestId(PANE_PART.START));
  const end = () => within(screen.getByTestId(PANE_PART.END));
  const editorTitle = (titleKey: string) => end().getByRole("header", { name: t(titleKey) });
  const skippedRow = { name: new RegExp(`^${literal(t("alarm.hub.skipped.title"))}`) };

  /** The hub, then one of its alarms opened from its row, as a person reaches it. */
  const renderFromHub = async (titleKey = "alarm.settings.fajrAlarm") => {
    const app = await renderApp(SETTINGS_ALARM.href);
    await userEvent.press(await screen.findByRole("button", { name: rowName(titleKey) }));
    expect(editorTitle(titleKey)).toBeOnTheScreen();
    return app;
  };
  const previewName = t("a11y.alarm.previewAlarm", { seconds: PREVIEW_ALARM_SECONDS });

  afterEach(async () => {
    await setWindow(PHONE);
  });

  it.each(windows)(
    "draws the list beside the editor where two panes fit: $width x $height, RTL $isRTL",
    async ({ width, height, isRTL, two }) => {
      await setWindow({ width, height });
      const app = await renderInRoot(ALARM_TYPE.FAJR, isRTL);

      expect(
        await screen.findByRole("header", { name: t("alarm.settings.fajrAlarm") })
      ).toBeOnTheScreen();
      if (two) {
        expect(
          await start().findByRole("button", {
            name: rowName("alarm.settings.fajrAlarm"),
            selected: true,
          })
        ).toBeOnTheScreen();
        expect(
          start().queryByRole("button", {
            name: rowName("alarm.settings.fridayAlarm"),
            selected: true,
          })
        ).toBeNull();
        expect(editorTitle("alarm.settings.fajrAlarm")).toBeOnTheScreen();
      } else {
        // A phone window draws the editor alone, as before.
        expect(screen.queryByTestId(PANE_PART.START)).toBeNull();
        expect(
          screen.queryByRole("button", { name: rowName("alarm.settings.fridayAlarm") })
        ).toBeNull();
      }
      // Nothing is put under an editor that was opened on its own.
      expect(namesOf(app)).toEqual([ALARM_SETTINGS_ROUTE]);
    }
  );

  it.each(windows.filter(({ isRTL }) => !isRTL))(
    "leads back to the screen that opened the editor: $width x $height",
    async ({ width, height, two }) => {
      await setWindow({ width, height });
      const app = await renderApp("/");

      await act(() => router.push(editorHref(ALARM_TYPE.FAJR)));

      expect(
        await screen.findByRole("header", { name: t("alarm.settings.fajrAlarm") })
      ).toBeOnTheScreen();
      expect(namesOf(app)).toEqual([OPENER, ALARM_SETTINGS_ROUTE]);
      if (two) {
        expect(
          start().getByRole("button", { name: rowName("alarm.settings.fajrAlarm"), selected: true })
        ).toBeOnTheScreen();
      }
      await act(() => router.back());
      expect(namesOf(app)).toEqual([OPENER]);
    }
  );

  it("leads back to its opener after a fold", async () => {
    await setWindow(WIDE);
    const app = await renderApp("/");
    await act(() => router.push(editorHref(ALARM_TYPE.FAJR)));
    await start().findByRole("button", { name: rowName("alarm.settings.fajrAlarm") });

    await setWindow(PHONE);

    expect(namesOf(app)).toEqual([OPENER, ALARM_SETTINGS_ROUTE]);
    await act(() => router.back());
    expect(namesOf(app)).toEqual([OPENER]);
  });

  it("gives the list beside an editor opened elsewhere no back of its own", async () => {
    await setWindow(WIDE);
    await renderApp("/");
    await act(() => router.push(editorHref(ALARM_TYPE.FAJR)));
    await start().findByRole("button", { name: rowName("alarm.settings.fajrAlarm") });

    const back = new RegExp(
      `^(${literal(t("a11y.back"))}|${literal(t("a11y.backTo", { screen: "" }).trim())})`
    );
    expect(start().queryByRole("button", { name: back })).toBeNull();
    expect(end().getByRole("button", { name: back })).toBeOnTheScreen();
  });

  it.each([
    { from: "the hub", open: () => renderFromHub() },
    {
      from: "elsewhere",
      open: async () => {
        await renderApp(BACK_DESTINATION.HOME.href);
        await act(() => router.push(editorHref(ALARM_TYPE.FAJR)));
      },
    },
  ])("keeps the tabs in the side rail beside an editor opened from $from", async ({ open }) => {
    await setWindow(WIDE);
    await open();
    expect(await start().findByRole("button", { selected: true })).toBeOnTheScreen();

    expect(screen.getByTestId(SIDE_RAIL_PART.RAIL)).toBeOnTheScreen();
  });

  it("places the list at the reading start in RTL", async () => {
    await setWindow(WIDE);
    await renderInRoot(ALARM_TYPE.FAJR, true);
    await start().findByRole("button", { name: rowName("alarm.settings.fajrAlarm") });

    const layout = await layOutHost(screen.getByTestId(PANE_PART.PAIR), {
      width: WIDE.width,
      direction: AppDirection.RTL,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    const list = layout.span(screen.getByTestId(PANE_PART.START));
    const editor = layout.span(screen.getByTestId(PANE_PART.END));
    expect(list.left).toBeGreaterThan(editor.left + editor.width - 1);
  });

  it("opens the other alarm in the same page beside the same list, and back leaves once", async () => {
    await setWindow(WIDE);
    const app = await renderFromHub();
    // A remounted list would hand back new rows, its scroll and state gone.
    const fajrRow = start().getByRole("button", { name: rowName("alarm.settings.fajrAlarm") });

    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fridayAlarm") })
    );
    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fajrAlarm") })
    );
    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fridayAlarm") })
    );

    expect(editorTitle("alarm.settings.fridayAlarm")).toBeOnTheScreen();
    expect(
      start().getByRole("button", { name: rowName("alarm.settings.fridayAlarm"), selected: true })
    ).toBeOnTheScreen();
    expect(stackOf(app)).toEqual([
      expect.objectContaining({ name: SETTINGS_ALARM.route }),
      { name: ALARM_SETTINGS_ROUTE, params: { type: ALARM_TYPE.FRIDAY } },
    ]);
    expect(start().getByRole("button", { name: rowName("alarm.settings.fajrAlarm") })).toBe(
      fajrRow
    );

    await act(() => router.back());
    expect(stackOf(app)?.map(({ name }) => name)).toEqual([SETTINGS_ALARM.route]);
  });

  it("ends a counting rehearsal's countdown on another row, as leaving does", async () => {
    jest.mocked(schedulePreviewAlarm).mockClear().mockResolvedValue("preview");
    useAlarmSettingsStore.setState({
      [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
    });
    armFajr();
    await setWindow(WIDE);
    await renderInRoot();

    await userEvent.press(await end().findByRole("button", { name: previewName }));
    expect(end().getByRole("button", { name: previewName })).toHaveTextContent(
      t("alarm.settings.previewAlarmPending", { seconds: PREVIEW_ALARM_SECONDS })
    );

    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fridayAlarm") })
    );
    expect(editorTitle("alarm.settings.fridayAlarm")).toBeOnTheScreen();
    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fajrAlarm") })
    );

    // The alarm it scheduled still rings; only this page's countdown is gone.
    const button = await end().findByRole("button", { name: previewName });
    expect(button).toHaveTextContent(t("alarm.settings.previewAlarm"));
    expect(button).not.toBeDisabled();
    expect(schedulePreviewAlarm).toHaveBeenCalledTimes(1);
  });

  it("selects Friday for an unknown alarm route", async () => {
    await setWindow(WIDE);
    await renderInRoot("unknown");

    expect(editorTitle("alarm.settings.fridayAlarm")).toBeOnTheScreen();
    expect(
      start().getByRole("button", {
        name: rowName("alarm.settings.fridayAlarm"),
        selected: true,
      })
    ).toBeOnTheScreen();
  });

  it("keeps feedback open when an earlier readiness check fails", async () => {
    await setWindow(WIDE);
    const app = await renderInRoot();
    const report = await start().findByRole("button", { name: t("feedback.reportProblem") });
    const read = later<AlarmPermission[]>();
    jest.mocked(readAlarmPermissions).mockReturnValueOnce(read.promise);

    await turnOn();
    await userEvent.press(report);
    await act(async () => read.release([]));

    expect(namesOf(app)?.at(-1)).toBe(BACK_DESTINATION.SETTINGS_FEEDBACK.route);
  });

  it("keeps a later Off when an earlier enable passes readiness", async () => {
    const read = later<AlarmPermission[]>();
    jest.mocked(readAlarmPermissions).mockReturnValueOnce(read.promise);
    await renderScreen();
    await turnOn();

    await act(async () =>
      useAlarmSettingsStore.setState({
        [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
      })
    );
    await flip(await enableSwitch());
    await act(async () => read.release([{ id: N, granted: true, canRequestInApp: false }]));

    expect(mockSetEnabled.mock.calls).toEqual([[false]]);
  });

  it.each(["preview", null])(
    "starts no UI timer after switching during a preview returning %s",
    async (result) => {
      const schedule = later<string | null>();
      jest.mocked(schedulePreviewAlarm).mockReturnValueOnce(schedule.promise);
      useAlarmSettingsStore.setState({
        [ALARM_TYPE.FAJR]: { ...useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR], enabled: true },
      });
      armFajr();
      await setWindow(WIDE);
      await renderInRoot();
      await userEvent.press(await end().findByRole("button", { name: previewName }));
      await userEvent.press(
        start().getByRole("button", { name: rowName("alarm.settings.fridayAlarm") })
      );
      const interval = jest.spyOn(global, "setInterval");
      const timeout = jest.spyOn(global, "setTimeout");
      try {
        await act(async () => schedule.release(result));
        expect(interval).not.toHaveBeenCalledWith(expect.any(Function), 1000);
        expect(timeout).not.toHaveBeenCalledWith(expect.any(Function), 3000);
      } finally {
        interval.mockRestore();
        timeout.mockRestore();
      }
    }
  );

  it("checks both enable requests and opens no gate from the swapped alarm", async () => {
    await setWindow(WIDE);
    const app = await renderInRoot();
    await start().findByRole("button", { name: rowName("alarm.settings.fajrAlarm") });
    const read = later<AlarmPermission[]>();
    jest.mocked(readAlarmPermissions).mockClear().mockReturnValueOnce(read.promise);

    await flip(await enableSwitch());
    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fridayAlarm") })
    );
    expect(editorTitle("alarm.settings.fridayAlarm")).toBeOnTheScreen();
    await flip(await enableSwitch());
    await act(async () => read.release([]));

    expect(readAlarmPermissions).toHaveBeenCalledTimes(2);
    const names = namesOf(app) ?? [];
    expect(names.slice(names.indexOf(ALARM_SETTINGS_ROUTE) + 1)).toEqual([]);
    expect(mockSetEnabled).toHaveBeenCalledWith(true);
  });

  it("draws the skipped row on the hub only, and reads nothing more beside an alarm", async () => {
    missing(B);
    await setWindow(WIDE);
    await renderApp(SETTINGS_ALARM.href);
    await userEvent.press(await screen.findByRole("button", { name: t("common.notNow") }));
    expect(await start().findByRole("button", skippedRow)).toBeOnTheScreen();
    const reads = jest.mocked(readAlarmPermissions).mock.calls.length;

    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fajrAlarm") })
    );

    expect(editorTitle("alarm.settings.fajrAlarm")).toBeOnTheScreen();
    // Beside an alarm the gates are not drawn, so the row would lead nowhere.
    expect(start().queryByRole("button", skippedRow)).toBeNull();
    expect(readAlarmPermissions).toHaveBeenCalledTimes(reads);
  });

  it("reads once per return to the app, for the hub and the list beside an alarm", async () => {
    captureAppState();
    const back = () => act(async () => emitAppState(APP_STATE.BACKGROUND, APP_STATE.ACTIVE));
    await setWindow(WIDE);
    await renderApp(SETTINGS_ALARM.href);
    await start().findByRole("button", { name: rowName("alarm.settings.fajrAlarm") });
    await back();
    const reads = jest.mocked(readAlarmPermissions).mock.calls.length;

    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fajrAlarm") })
    );
    expect(editorTitle("alarm.settings.fajrAlarm")).toBeOnTheScreen();
    expect(readAlarmPermissions).toHaveBeenCalledTimes(reads);

    await back();
    expect(readAlarmPermissions).toHaveBeenCalledTimes(reads + 1);
  });

  // Notifications turned off from the shade: the app never left the front.
  it("reads again in the gate a flip opens, with the hub still open beneath", async () => {
    await renderApp(SETTINGS_ALARM.href);
    await userEvent.press(
      await screen.findByRole("button", { name: rowName("alarm.settings.fajrAlarm") })
    );
    missing(N);

    await turnOn();

    expect(await screen.findByText(t(ALARM_PERMISSION_TITLE_KEY[N]))).toBeOnTheScreen();
    expect(screen.queryByText(t("alarm.hub.deviceReady.title"))).toBeNull();
    expect(mockSetEnabled).not.toHaveBeenCalled();
  });

  it("still opens the gate when the person leaves before the check answers", async () => {
    missing(N);
    const app = await renderApp("/");
    await act(() => router.push(editorHref(ALARM_TYPE.FAJR)));
    const read = later<AlarmPermission[]>();
    jest.mocked(readAlarmPermissions).mockReturnValueOnce(read.promise);

    await turnOn();
    await act(() => router.back());
    expect(namesOf(app)).toEqual([OPENER]);
    await act(async () => read.release([]));

    expect(namesOf(app)).toEqual([OPENER, SETTINGS_ALARM.route]);
    expect(mockSetEnabled).not.toHaveBeenCalled();
  });

  it("lets a flip to off through while the other alarm's check reads", async () => {
    useAlarmSettingsStore.setState({
      [ALARM_TYPE.FRIDAY]: {
        ...useAlarmSettingsStore.getState()[ALARM_TYPE.FRIDAY],
        enabled: true,
      },
    });
    await setWindow(WIDE);
    await renderInRoot();
    await start().findByRole("button", { name: rowName("alarm.settings.fajrAlarm") });
    const read = later<AlarmPermission[]>();
    jest.mocked(readAlarmPermissions).mockReturnValueOnce(read.promise);

    await turnOn();
    await userEvent.press(
      start().getByRole("button", { name: rowName("alarm.settings.fridayAlarm") })
    );
    expect(editorTitle("alarm.settings.fridayAlarm")).toBeOnTheScreen();
    await flip(await enableSwitch());

    expect(mockSetEnabled).toHaveBeenCalledWith(false);
    await act(async () => read.release([]));
  });

  it.each([
    { from: "the hub", open: () => renderFromHub() },
    { from: "elsewhere", open: () => renderInRoot() },
  ])("draws one sky behind the list and the editor opened from $from", async ({ open }) => {
    const hidden = { includeHiddenElements: true };
    await setWindow(WIDE);
    await open();
    await start().findByRole("button", { name: rowName("alarm.settings.fajrAlarm") });

    const route = within(screen.getByTestId(screenTopEdgeId(ALARM_SETTINGS_ROUTE)));
    expect(route.getAllByTestId(SKY_PART.CANVAS, hidden)).toHaveLength(1);
    expect(start().queryAllByTestId(SKY_PART.CANVAS, hidden)).toHaveLength(0);
  });
});

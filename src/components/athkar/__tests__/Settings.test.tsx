import { Alert } from "react-native";
import { PermissionStatus } from "expo-notifications";
import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";

import Settings from "@/components/athkar/Settings";
import { HOLD } from "@/components/ui/hold-to-confirm";
import {
  ATHKAR_GROUP_ORDER,
  ATHKAR_GROUP_ORDERS,
  ATHKAR_TYPE,
  DEFAULT_ATHKAR_GROUP_ORDER,
  type AthkarGroupOrder,
} from "@/constants/Athkar";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AppLocale } from "@/enums/app";
import { RESET_FINISH, type ResetFinish } from "@/enums/athkar";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";
import { renderWithTheme } from "@/test-helpers/theme";
import type { AthkarState } from "@/types/athkar";

const mockReminders = {
  morningNotification: { enabled: true, hour: 6, minute: 0 },
  eveningNotification: { enabled: true, hour: 17, minute: 30 },
  updateAthkarNotificationSetting: jest.fn(),
};

const mockPush = jest.fn();
// The phone's answer, set per test; allowed unless a test says otherwise.
const mockPermission: { status: PermissionStatus } = { status: PermissionStatus.GRANTED };
jest.mock("@/hooks/useNotificationPermission", () => ({
  useNotificationPermission: () => mockPermission.status,
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
// The real stores open SQLite and reach the notification scheduler.
jest.mock("@/stores/notification", () => ({ useNotificationStore: () => mockReminders }));
const mockResetProgress = jest.fn(async (_finish?: ResetFinish) => {});
// The day's finishes and the streak's pause, set per test.
const mockDay = { morning: false, evening: false, paused: false };
const mockPeriod: { current: AthkarState["currentType"] } = { current: ATHKAR_TYPE.MORNING };
const mockGroupOrder: { current: AthkarGroupOrder } = { current: DEFAULT_ATHKAR_GROUP_ORDER };
const mockSetGroupOrder = jest.fn((order: AthkarGroupOrder) => {
  mockGroupOrder.current = order;
});
// Whether giving the finish back would move the streak, set per test.
const mockCredit: { held: boolean | Error | Promise<boolean>; crediting: number | null } = {
  held: true,
  crediting: null,
};
jest.mock("@/services/athkar-db", () => ({
  AthkarDB: {
    holdsStreakCredit: async () => {
      const held = await mockCredit.held;
      if (held instanceof Error) throw held;
      return held;
    },
  },
}));
jest.mock("@/stores/athkar", () => ({
  useAthkarStore: () => ({
    settings: { showStreak: false, showTranslation: false, groupOrder: mockGroupOrder.current },
    shortVersion: false,
    currentType: mockPeriod.current,
    todayCompleted: { morning: mockDay.morning, evening: mockDay.evening },
    progressDay: 20261118,
    streakCrediting: mockCredit.crediting,
    streak: { isPaused: mockDay.paused },
    resetProgress: (finish?: ResetFinish) => mockResetProgress(finish),
    setGroupOrder: (order: AthkarGroupOrder) => mockSetGroupOrder(order),
  }),
}));
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
// The choice's sliding mark is reanimated, which cannot load under jest.
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
// The fill is reanimated, which cannot load under jest; it is drawing only.
jest.mock("@/components/ui/hold-to-confirm/Fill", () => ({ Fill: () => null }));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));
// The row reads the store through a selector and draws a look; it has its own suite.
const mockLookRow = "look-row";
jest.mock("@/components/athkar/looks/LookRow", () => {
  const { View } = jest.requireActual("react-native");
  return { LookRow: () => <View testID={mockLookRow} /> };
});

const t = i18n.t.bind(i18n);

const timeButton = (spoken: string) =>
  screen.getByRole("button", {
    name: t("a11y.join", { first: t("settings.athkar.notifications.time"), second: spoken }),
  });

describe("Athkar settings look", () => {
  it("puts the look row above the reminders", async () => {
    await renderWithTheme(<Settings />);

    expect(screen.getByTestId(mockLookRow)).toBeOnTheScreen();
    const drawn = JSON.stringify(screen.toJSON());
    const row = drawn.indexOf(mockLookRow);
    for (const period of [ATHKAR_TYPE.MORNING, ATHKAR_TYPE.EVENING]) {
      const reminder = drawn.indexOf(t(`settings.athkar.notifications.${period}.title`));
      expect(reminder).toBeGreaterThan(row);
    }
  });
});

describe("Athkar settings reminder time", () => {
  beforeEach(() => {
    useAppStore.setState({ locale: AppLocale.EN });
    usePreferencesStore.setState({ use24HourTime: false });
  });

  it("names each reminder button with the time it shows", async () => {
    await renderWithTheme(<Settings />);

    const morning = timeButton(t("a11y.time.am", { time: "6:00" }));
    const evening = timeButton(t("a11y.time.pm", { time: "5:30" }));
    expect(within(morning).getByText("6:00 AM")).toBeTruthy();
    expect(within(evening).getByText("5:30 PM")).toBeTruthy();
  });

  it("draws and says each time on the 24-hour clock a reader prefers", async () => {
    usePreferencesStore.setState({ use24HourTime: true });
    await renderWithTheme(<Settings />);

    expect(within(timeButton("06:00")).getByText("06:00")).toBeTruthy();
    expect(within(timeButton("17:30")).getByText("17:30")).toBeTruthy();
  });

  it("draws each time in the reader's digits", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ use24HourTime: true, useWesternNumerals: false });
    await renderWithTheme(<Settings />);

    expect(screen.getByText(localizeDigits("17:30", AppLocale.AR, false))).toBeTruthy();
  });

  // The picker opens on the time the row shows, read the same way.
  describe.each([
    { clock: "12-hour", locale: AppLocale.EN, use24HourTime: false, western: true },
    { clock: "24-hour", locale: AppLocale.EN, use24HourTime: true, western: true },
    { clock: "12-hour", locale: AppLocale.AR, use24HourTime: false, western: false },
    { clock: "24-hour", locale: AppLocale.AR, use24HourTime: true, western: false },
    { clock: "24-hour", locale: AppLocale.AR, use24HourTime: true, western: true },
  ])("on the $clock clock in $locale, western digits $western", (reading) => {
    beforeEach(() => {
      useAppStore.setState({ locale: reading.locale });
      usePreferencesStore.setState({
        use24HourTime: reading.use24HourTime,
        useWesternNumerals: reading.western,
      });
    });

    it.each([ATHKAR_TYPE.MORNING, ATHKAR_TYPE.EVENING])(
      "opens the %s picker on the time its row shows",
      async (period) => {
        await renderWithTheme(<Settings />);
        const buttons = screen.getAllByRole("button", {
          name: new RegExp(`^${t("settings.athkar.notifications.time")}`),
        });
        const button = buttons[period === ATHKAR_TYPE.MORNING ? 0 : 1];
        // The row's name, then the time it shows.
        const shown = within(button).getAllByText(/\S/).at(-1)!.props.children as string;

        await userEvent.press(button);

        // The open picker hides the screen under it from a screen reader.
        expect(screen.getAllByText(shown, { includeHiddenElements: true })).toHaveLength(2);
      }
    );

    it("names the picker's hours and minutes in the reader's digits", async () => {
      await renderWithTheme(<Settings />);
      await userEvent.press(
        screen.getAllByRole("button", {
          name: new RegExp(`^${t("settings.athkar.notifications.time")}`),
        })[1]
      );

      const hour = reading.use24HourTime ? "17" : "5";
      expect(
        within(screen.getByLabelText(t("common.hourLabel"))).getByRole("radio", {
          name: localizeDigits(hour, reading.locale, reading.western),
          selected: true,
        })
      ).toBeTruthy();
      expect(
        within(screen.getByLabelText(t("common.minute"))).getByRole("radio", {
          name: localizeDigits("30", reading.locale, reading.western),
          selected: true,
        })
      ).toBeTruthy();
    });
  });

  it("says the reminder label once, inside each time button", async () => {
    await renderWithTheme(<Settings />);

    const label = t("settings.athkar.notifications.time");
    const buttons = [
      timeButton(t("a11y.time.am", { time: "6:00" })),
      timeButton(t("a11y.time.pm", { time: "5:30" })),
    ];
    expect(screen.getAllByText(label)).toHaveLength(2);
    for (const button of buttons) expect(within(button).getByText(label)).toBeOnTheScreen();
  });

  it.each([
    {
      type: ATHKAR_TYPE.MORNING,
      spoken: t("a11y.time.am", { time: "6:00" }),
      title: t("settings.athkar.notifications.morning.title"),
    },
    {
      type: ATHKAR_TYPE.EVENING,
      spoken: t("a11y.time.pm", { time: "5:30" }),
      title: t("settings.athkar.notifications.evening.title"),
    },
  ])("titles the picker with the $type reminder", async ({ spoken, title }) => {
    await renderWithTheme(<Settings />);

    await userEvent.press(timeButton(spoken));

    expect(screen.getByRole("header", { name: title })).toBeTruthy();
  });
});

describe("Athkar settings switches", () => {
  beforeEach(() => mockReminders.updateAthkarNotificationSetting.mockClear());

  it.each([
    { type: ATHKAR_TYPE.MORNING, hour: 6, minute: 0 },
    { type: ATHKAR_TYPE.EVENING, hour: 17, minute: 30 },
  ])("turns the $type reminder off from its row, keeping its time", async (reminder) => {
    await renderWithTheme(<Settings />);
    const row = screen.getByRole("switch", {
      name: t(`settings.athkar.notifications.${reminder.type}.title`),
    });
    expect(row).toBeChecked();

    await userEvent.press(row);

    expect(mockReminders.updateAthkarNotificationSetting).toHaveBeenCalledWith({
      ...reminder,
      enabled: false,
    });
  });

  it("opens the athkar audio settings", async () => {
    mockPush.mockClear();
    await renderWithTheme(<Settings />);

    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.join", {
          first: t("settings.athkarAudio.title"),
          second: t("settings.athkarAudio.description"),
        }),
      })
    );

    expect(mockPush).toHaveBeenCalledWith(BACK_DESTINATION.SETTINGS_ATHKAR_AUDIO.href);
  });

  // Nothing on the Athkar screens draws a streak.
  it("offers no streak switch", async () => {
    await renderWithTheme(<Settings />);

    expect(screen.queryByText(t("settings.athkar.showStreak.title"))).toBeNull();
    expect(
      screen.queryByRole("switch", { name: t("settings.athkar.showStreak.title") })
    ).toBeNull();
  });
});

describe("Athkar settings reset", () => {
  const reset = () => screen.getByRole("button", { name: t("common.resetDailyProgress") });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  const hold = (ms: number) =>
    user().longPress(reset(), {
      duration: ms,
    });

  it.each([
    [ATHKAR_TYPE.MORNING, "athkar.session.resetMessage.morning"],
    [ATHKAR_TYPE.EVENING, "athkar.session.resetMessage.evening"],
  ] as const)(
    "names the %s counts a reset returns to zero, beside the control",
    async (period, key) => {
      mockPeriod.current = period;
      await renderWithTheme(<Settings />);

      expect(screen.getByText(t(key))).toBeOnTheScreen();
      mockPeriod.current = ATHKAR_TYPE.MORNING;
    }
  );

  it("resets the session after a full hold", async () => {
    await renderWithTheme(<Settings />);
    await hold(HOLD.DEFAULT_MS + HOLD.TICK_MS / 10);

    expect(mockResetProgress).toHaveBeenCalledTimes(1);
  });

  it("keeps the counts when the hold ends early", async () => {
    await renderWithTheme(<Settings />);
    await hold(HOLD.DEFAULT_MS - HOLD.TICK_MS);

    expect(mockResetProgress).not.toHaveBeenCalled();
  });

  it("asks a screen reader's person before it resets", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderWithTheme(<Settings />);
    fireEvent(reset(), "accessibilityTap");

    expect(alert).toHaveBeenCalledWith(
      t("common.resetDailyProgress"),
      t("athkar.session.resetMessage.morning"),
      expect.any(Array)
    );
    expect(mockResetProgress).not.toHaveBeenCalled();
    // The hold instruction is for a finger; the dialog replaces it.
    expect(screen.queryByText(t("a11y.athkar.holdToResetHint"))).toBeNull();
    expect(
      screen.getByText(t("a11y.athkar.holdToResetHint"), { includeHiddenElements: true })
    ).toBeOnTheScreen();
  });
});

describe("Athkar settings reset of a finished session", () => {
  // The row reads its label, then the streak line when it shows one.
  const label = () =>
    new RegExp(
      `^${t("athkar.session.resetKeep.label.morning").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`
    );
  const keep = () =>
    screen.getByRole("switch", {
      name: label(),
    });
  const reset = () => screen.getByRole("button", { name: t("common.resetDailyProgress") });
  const hold = () =>
    user().longPress(reset(), {
      duration: HOLD.DEFAULT_MS + HOLD.TICK_MS / 10,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    Object.assign(mockDay, { morning: true, evening: false, paused: false });
  });
  afterEach(() => {
    jest.useRealTimers();
    Object.assign(mockDay, { morning: false, evening: false, paused: false });
    Object.assign(mockCredit, { held: true, crediting: null });
  });

  it("offers no choice while the session is unfinished", async () => {
    mockDay.morning = false;
    await renderWithTheme(<Settings />);

    expect(screen.queryByRole("switch", { name: label() })).toBeNull();
    await hold();
    expect(mockResetProgress).toHaveBeenCalledWith(undefined);
  });

  it("keeps the finish by default, and again after the screen opens anew", async () => {
    const first = await renderWithTheme(<Settings />);
    expect(keep()).toBeChecked();
    await user().press(keep());
    expect(keep()).not.toBeChecked();
    await first.unmount();

    await renderWithTheme(<Settings />);
    expect(keep()).toBeChecked();
    await hold();
    expect(mockResetProgress).toHaveBeenCalledWith(RESET_FINISH.KEEP);
  });

  it("gives the finish back when the switch is off", async () => {
    await renderWithTheme(<Settings />);
    await user().press(keep());
    await hold();

    expect(mockResetProgress).toHaveBeenCalledWith(RESET_FINISH.GIVE_BACK);
  });

  it("says nothing of the streak with only this session finished", async () => {
    await renderWithTheme(<Settings />);

    expect(screen.queryByText(t("athkar.session.resetKeep.streakStays"))).toBeNull();
    expect(screen.queryByText(t("athkar.session.resetKeep.streakLeaves"))).toBeNull();
  });

  it("says what the switch does to the streak when the day counts", async () => {
    mockDay.evening = true;
    await renderWithTheme(<Settings />);
    expect(screen.getByText(t("athkar.session.resetKeep.streakStays"))).toBeOnTheScreen();

    await user().press(keep());
    expect(screen.getByText(t("athkar.session.resetKeep.streakLeaves"))).toBeOnTheScreen();
  });

  it.each([
    [true, "athkar.session.resetKeep.streakLeaves"],
    [false, "athkar.session.resetKeep.streakUnchanged"],
  ] as const)("follows the day's credit alone, paused or not: held %s", async (held, line) => {
    Object.assign(mockDay, { evening: true, paused: true });
    mockCredit.held = held;
    await renderWithTheme(<Settings />);
    await user().press(keep());

    expect(await screen.findByText(t(line))).toBeOnTheScreen();
  });

  it("says the streak stays when the day holds no credit to give back", async () => {
    mockDay.evening = true;
    mockCredit.held = false;
    await renderWithTheme(<Settings />);
    await user().press(keep());

    expect(
      await screen.findByText(t("athkar.session.resetKeep.streakUnchanged"))
    ).toBeOnTheScreen();
    expect(screen.queryByText(t("athkar.session.resetKeep.streakLeaves"))).toBeNull();
  });

  it("reads the day's credit again once its write lands", async () => {
    mockDay.evening = true;
    mockCredit.held = false;
    const { rerender } = await renderWithTheme(<Settings />);
    await user().press(keep());
    const unchanged = t("athkar.session.resetKeep.streakUnchanged");
    expect(await screen.findByText(unchanged)).toBeOnTheScreen();

    mockCredit.crediting = 20261118;
    await rerender(<Settings />);
    // The read after the write has not landed yet.
    let land!: (held: boolean) => void;
    const read = new Promise<boolean>((resolve) => (land = resolve));
    Object.assign(mockCredit, { crediting: null, held: read });
    await rerender(<Settings />);
    expect(screen.getByText(t("athkar.session.resetKeep.streakLeaves"))).toBeOnTheScreen();

    await act(async () => land(false));
    expect(await screen.findByText(unchanged)).toBeOnTheScreen();
  });

  it("counts a finish whose credit is still being written as credited", async () => {
    mockDay.evening = true;
    Object.assign(mockCredit, { held: false, crediting: 20261118 });
    await renderWithTheme(<Settings />);
    await user().press(keep());
    await act(async () => jest.advanceTimersByTimeAsync(100));

    expect(screen.getByText(t("athkar.session.resetKeep.streakLeaves"))).toBeOnTheScreen();
    expect(screen.queryByText(t("athkar.session.resetKeep.streakUnchanged"))).toBeNull();
  });

  it("warns the day may leave the streak when the credit cannot be read", async () => {
    mockDay.evening = true;
    mockCredit.held = new Error("db closed");
    await renderWithTheme(<Settings />);
    await user().press(keep());
    await act(async () => jest.advanceTimersByTimeAsync(100));

    expect(screen.getByText(t("athkar.session.resetKeep.streakLeaves"))).toBeOnTheScreen();
  });

  it("tells a screen reader's person the same outcome the switch chose", async () => {
    mockDay.evening = true;
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const message = (...keys: Parameters<typeof t>[0][]) => keys.map((k) => t(k)).join(" ");
    await renderWithTheme(<Settings />);

    await act(async () => fireEvent(reset(), "accessibilityTap"));
    expect(alert).toHaveBeenLastCalledWith(
      t("common.resetDailyProgress"),
      message(
        "athkar.session.resetMessage.morning",
        "athkar.session.resetKeep.kept.morning",
        "athkar.session.resetKeep.streakStays"
      ),
      expect.any(Array)
    );

    await user().press(keep());
    await act(async () => fireEvent(reset(), "accessibilityTap"));
    expect(alert).toHaveBeenLastCalledWith(
      t("common.resetDailyProgress"),
      message(
        "athkar.session.resetMessage.morning",
        "athkar.session.resetKeep.removed.morning",
        "athkar.session.resetKeep.streakLeaves"
      ),
      expect.any(Array)
    );
    const buttons = alert.mock.calls.at(-1)?.[2] ?? [];
    await act(async () => buttons.find((b) => b.style !== "cancel")?.onPress?.());
    expect(mockResetProgress).toHaveBeenCalledWith(RESET_FINISH.GIVE_BACK);
  });
});

describe("Athkar settings group order", () => {
  const group = () => screen.getByLabelText(t("a11y.athkar.groupOrder.label"));
  const chosen = () => within(group()).getByRole("radio", { selected: true });
  const name = (order: AthkarGroupOrder) => t(`a11y.athkar.groupOrder.options.${order}`);
  const shown = (order: AthkarGroupOrder) => t(`settings.athkar.groupOrder.options.${order}`);
  const option = (order: AthkarGroupOrder) =>
    within(group()).getByRole("radio", { name: name(order) });

  beforeEach(() => {
    mockGroupOrder.current = DEFAULT_ATHKAR_GROUP_ORDER;
    mockSetGroupOrder.mockClear();
  });

  it("offers each order, with the one in use selected", async () => {
    await renderWithTheme(<Settings />);

    expect(group()).toHaveProp("accessibilityRole", "radiogroup");
    expect(screen.getByText(t("settings.athkar.groupOrder.description"))).toBeOnTheScreen();
    expect(ATHKAR_GROUP_ORDERS.map(option)).toHaveLength(ATHKAR_GROUP_ORDERS.length);
    expect(chosen()).toHaveAccessibleName(name(DEFAULT_ATHKAR_GROUP_ORDER));
  });

  it.each(ATHKAR_GROUP_ORDERS)("speaks %s starting with the words it shows", async (order) => {
    await renderWithTheme(<Settings />);

    expect(within(option(order)).getByText(shown(order))).toBeOnTheScreen();
    expect(name(order).startsWith(shown(order))).toBe(true);
    expect(name(order)).not.toBe(shown(order));
  });

  it("stores the order a person chooses", async () => {
    const { rerender } = await renderWithTheme(<Settings />);

    await userEvent.press(option(ATHKAR_GROUP_ORDER.EACH_IN_FULL));
    expect(mockSetGroupOrder).toHaveBeenCalledWith(ATHKAR_GROUP_ORDER.EACH_IN_FULL);

    await rerender(<Settings />);
    expect(chosen()).toHaveAccessibleName(name(ATHKAR_GROUP_ORDER.EACH_IN_FULL));
  });
});

// en and ar quote the dhikr in their own script only: a second script in one
// paragraph lets Android lay the whole line out in the other direction.
describe("Athkar settings short version", () => {
  const ARABIC_SCRIPT = /\p{Script=Arabic}/u;
  const LATIN_RUN = /[A-Za-z]{2,}/;
  const shortVersionText = () =>
    screen.getByRole("switch", { name: new RegExp(`^${t("settings.athkar.shortVersion.title")}`) })
      .props.accessibilityLabel as string;

  afterEach(() => {
    useAppStore.setState({ locale: AppLocale.EN });
    return act(() => i18n.changeLanguage(AppLocale.EN));
  });

  it.each([
    { locale: AppLocale.EN, otherScript: ARABIC_SCRIPT },
    { locale: AppLocale.AR, otherScript: LATIN_RUN },
  ])("quotes the dhikr in $locale's script alone", async ({ locale, otherScript }) => {
    useAppStore.setState({ locale });
    await act(() => i18n.changeLanguage(locale));
    await renderWithTheme(<Settings />);

    expect(shortVersionText()).toContain(t("settings.athkar.shortVersion.thikir"));
    expect(shortVersionText()).not.toMatch(otherScript);
  });
});

describe("Athkar settings without notifications", () => {
  afterEach(() => {
    mockPermission.status = PermissionStatus.GRANTED;
  });

  it.each([
    [
      PermissionStatus.UNDETERMINED,
      "alerts.permission.reminders.notAsked",
      "alerts.permission.allow",
    ],
    [
      PermissionStatus.DENIED,
      "alerts.permission.reminders.denied",
      "notification.permission.openSettings",
    ],
  ])("shows one note in place of both reminders when %s", async (status, body, action) => {
    mockPermission.status = status;
    await renderWithTheme(<Settings />);

    expect(screen.getByText(t(body))).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: t(action) })).toBeOnTheScreen();
    for (const period of [ATHKAR_TYPE.MORNING, ATHKAR_TYPE.EVENING]) {
      expect(screen.queryByText(t(`settings.athkar.notifications.${period}.title`))).toBeNull();
    }
    expect(screen.queryByText(t("settings.athkar.notifications.time"))).toBeNull();
  });

  it("keeps the other settings in view", async () => {
    mockPermission.status = PermissionStatus.DENIED;
    await renderWithTheme(<Settings />);

    expect(screen.getByText(t("settings.athkar.shortVersion.title"))).toBeOnTheScreen();
    expect(mockReminders.updateAthkarNotificationSetting).not.toHaveBeenCalled();
  });
});

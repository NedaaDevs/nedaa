/**
 * @jest-environment ./src/test-helpers/newYorkEnvironment.js
 */
// The phone sits in New York, ahead of Los Angeles, for the midday test.
// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import QadaSettings from "@/app/settings/qada";
import { AccessibilityInfo, Alert, Platform } from "react-native";
import { act, fireEvent, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { formatInTimeZone } from "date-fns-tz";
import { PermissionStatus } from "expo-notifications";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { QADA_LEAD_DAYS, QADA_REMINDER_TYPE } from "@/constants/Qada";
import { SYSTEM_SOUND } from "@/constants/Notification";
import { TOAST_KIND } from "@/constants/Toast";
import { AppLocale, PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { useNotificationStore } from "@/stores/notification";
import { useToastStore } from "@/stores/toast";
import { initialLocationDetails } from "@/types/location";
import { ThemeProvider } from "@/test-helpers/theme";
import type { CustomSound } from "@/types/customSound";
import type { QadaNotificationConfig } from "@/types/notification";
import { scheduleQadaNotifications } from "@/utils/qadaNotificationScheduler";
import { getSoundChoices } from "@/utils/sound";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }), event: jest.fn() },
}));
jest.mock("@/components/ui/hold-to-confirm/Fill", () => ({ Fill: () => null }));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn(async () => {}) }));

// The phone's answer, set per test; allowed unless a test says otherwise.
const mockPermission: { status: PermissionStatus } = { status: PermissionStatus.GRANTED };
jest.mock("@/hooks/useNotificationPermission", () => ({
  useNotificationPermission: () => mockPermission.status,
}));

type Saved = {
  reminder_type?: string;
  reminder_days?: number;
  custom_date?: string | null;
  privacy_mode?: number;
};
const mockQada = {
  reminderType: QADA_REMINDER_TYPE.NONE as string,
  reminderDays: 30 as number | null,
  customDate: null as string | null,
  privacyMode: false,
  totalMissed: 0 as number,
  totalCompleted: 0 as number,
  updateSettings: jest.fn(async (_settings: Saved) => true),
  remaining: 4,
  getRemaining: () => mockQada.remaining,
  resetAll: jest.fn(async () => true),
  loadData: jest.fn(async () => {}),
};

jest.mock("expo-router", () => {
  const actual = jest.requireActual("expo-router");
  return { ...actual, router: { ...actual.router, back: () => mockBack() } };
});
// The real store opens SQLite and reaches the notification scheduler.
jest.mock("@/stores/qada", () => {
  const useQadaStore = () => mockQada;
  useQadaStore.getState = () => mockQada;
  return { useQadaStore };
});
const mockUpdateDefault = jest.fn(async (..._args: unknown[]) => {});
jest.mock("@/stores/notification", () => {
  const { create } = jest.requireActual("zustand");
  const useNotificationStore = create(() => ({
    settings: { defaults: { qada: {} } },
    // As the real store does, takes the value before the write that can fail.
    updateDefault: (type: string, field: string, value: unknown) => {
      mockHoldQadaDefault({ [field]: value });
      return mockUpdateDefault(type, field, value);
    },
  }));
  const mockHoldQadaDefault = (held: object) =>
    useNotificationStore.setState(({ settings }: { settings: { defaults: { qada: object } } }) => ({
      settings: { defaults: { qada: { ...settings.defaults.qada, ...held } } },
    }));
  return { useNotificationStore };
});
const mockCustomSound: CustomSound = {
  id: "custom_qada",
  name: "Recorded reminder",
  contentUri: "content://media/custom_qada",
  fileName: "custom_qada.mp3",
  fileSize: 1,
  fileIdentifier: "custom_qada",
  availableFor: ["qada"],
  dateAdded: "2026-12-09",
};
jest.mock("@/stores/customSounds", () => ({
  useCustomSoundsStore: () => ({ customSounds: [mockCustomSound] }),
}));
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));
jest.mock("expo-notifications", () => ({
  ...jest.requireActual("expo-notifications"),
  getAllScheduledNotificationsAsync: async () => [],
}));
// What the scheduler reads, and what it books.
const mockStoredSettings = jest.fn();
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    getSettings: () => mockStoredSettings(),
    getRemainingCount: async () => mockQada.remaining,
  },
}));
const mockBookOnce = jest.fn();
const mockBookDaily = jest.fn();
jest.mock("@/utils/notifications", () => ({
  ...jest.requireActual("@/utils/notifications"),
  scheduleNotification: async (...args: unknown[]) => {
    mockBookOnce(...args);
    return { success: true };
  },
  scheduleRecurringNotification: async (...args: unknown[]) => {
    mockBookDaily(...args);
    return { success: true };
  },
}));
// Renders the picker's props, so a test can pick a date through them.
jest.mock("@react-native-community/datetimepicker", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: (props: object) => <View testID="date-picker" {...props} /> };
});

const t = i18n.t.bind(i18n);
const ROUTE = BACK_DESTINATION.SETTINGS_QADA;
const renderScreen = () =>
  renderRouter(
    { [ROUTE.route]: () => <QadaSettings /> },
    {
      initialUrl: ROUTE.href,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );
const mockBack = jest.fn();
const choose = (key: string) => userEvent.press(screen.getByRole("radio", { name: t(key) }));
const holdQadaDefault = (held: Partial<QadaNotificationConfig>) =>
  useNotificationStore.setState(({ settings }) => ({
    settings: {
      ...settings,
      defaults: { ...settings.defaults, qada: { ...settings.defaults.qada, ...held } },
    },
  }));
const radioGroup = (key: string) =>
  screen.getAllByLabelText(t(key)).find((node) => node.props.accessibilityRole === "radiogroup")!;
const dateRow = (status: string) =>
  screen.getByRole("button", {
    name: t("a11y.join", { first: t("qada.reminderDate"), second: status }),
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission.status = PermissionStatus.GRANTED;
  useAppStore.setState({ locale: AppLocale.EN });
  Object.assign(mockQada, {
    reminderType: QADA_REMINDER_TYPE.NONE,
    reminderDays: QADA_LEAD_DAYS.MONTH,
    customDate: null,
    privacyMode: false,
    totalMissed: 0,
    totalCompleted: 0,
    remaining: 4,
  });
  holdQadaDefault({ sound: SYSTEM_SOUND, vibration: true, enabled: true });
  useToastStore.setState({ toast: null });
  useLocationStore.setState({ locationDetails: initialLocationDetails });
});

afterEach(() => {
  jest.useRealTimers();
  return act(() => i18n.changeLanguage(AppLocale.EN));
});

// Pins the clock and the place, so the place's calendar is known.
const atPlace = (timezone: string, now: string) => {
  jest.useFakeTimers({ now: new Date(now) });
  useLocationStore.setState({ locationDetails: { ...initialLocationDetails, timezone } });
  return userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
};
const holdCustomDate = (customDate: string | null) =>
  Object.assign(mockQada, { reminderType: QADA_REMINDER_TYPE.CUSTOM, customDate });
const openPicker = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.press(screen.getByRole("button", { name: new RegExp(`^${t("qada.reminderDate")}`) }));
  return screen.getByTestId("date-picker");
};
const dayOf = (date: Date) => [date.getFullYear(), date.getMonth(), date.getDate()];

describe("Qada settings", () => {
  it("is titled Qada Settings and has no Save", async () => {
    await renderScreen();

    expect(screen.getByRole("header", { name: t("qada.settings.title") })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: t("common.save") })).toBeNull();
  });

  // A screen opened from here shows this title on its back button.
  it("gives screens it opens a back label that names it as its header does", async () => {
    await renderScreen();

    expect(screen.getByRole("header", { name: t(ROUTE.title) })).toBeOnTheScreen();
  });

  it("offers the reminder types as one named choice, the stored one selected", async () => {
    await renderScreen();

    const group = radioGroup("qada.settings.reminder");
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(within(group).getByRole("radio", { name: t("qada.settings.off") })).toBeSelected();
    expect(screen.getByRole("header", { name: t("qada.settings.reminder") })).toBeOnTheScreen();
  });

  // The enabled flag must be set before the write that schedules the reminder.
  it("turns reminders on, then writes the type with the stored lead time", async () => {
    mockQada.reminderDays = 14;
    await renderScreen();

    await choose("qada.settings.beforeRamadan");

    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "enabled", true);
    expect(mockQada.updateSettings).toHaveBeenCalledWith({
      reminder_type: QADA_REMINDER_TYPE.RAMADAN,
      reminder_days: 14,
    });
    expect(mockUpdateDefault.mock.invocationCallOrder[0]).toBeLessThan(
      mockQada.updateSettings.mock.invocationCallOrder[0]!
    );
    expect(screen.getByRole("radio", { name: t("qada.settings.beforeRamadan") })).toBeSelected();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("turns reminders off with Off", async () => {
    mockQada.reminderType = QADA_REMINDER_TYPE.RAMADAN;
    await renderScreen();

    await choose("qada.settings.off");

    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "enabled", false);
    expect(mockQada.updateSettings).toHaveBeenCalledWith({
      reminder_type: QADA_REMINDER_TYPE.NONE,
    });
  });

  it("puts the old choice back and says so when a write fails", async () => {
    mockQada.updateSettings.mockResolvedValueOnce(false);
    await renderScreen();

    await choose("qada.settings.beforeRamadan");

    expect(screen.getByRole("radio", { name: t("qada.settings.off") })).toBeSelected();
    expect(useToastStore.getState().toast).toMatchObject({
      kind: TOAST_KIND.ERROR,
      message: t("qada.saveFailed"),
    });
  });

  // Each failed write reads the type still stored, not the one shown when it began.
  it("leaves the reminder flag on the stored type when quick type writes fail", async () => {
    const writes: ((written: boolean) => void)[] = [];
    const pending = () => new Promise<boolean>((resolve) => writes.push(resolve));
    mockQada.updateSettings.mockImplementationOnce(pending).mockImplementationOnce(pending);
    await renderScreen();

    await choose("qada.settings.beforeRamadan");
    await choose("qada.settings.onDate");
    await act(async () => writes[0](false));
    await act(async () => writes[1](false));

    expect(mockUpdateDefault).toHaveBeenLastCalledWith("qada", "enabled", false);
    expect(screen.getByRole("radio", { name: t("qada.settings.off") })).toBeSelected();
  });

  it("offers four lead times, the stored one selected", async () => {
    mockQada.reminderType = QADA_REMINDER_TYPE.RAMADAN;
    await renderScreen();

    const group = radioGroup("qada.settings.startReminding");
    expect(within(group).getAllByRole("radio")).toHaveLength(4);
    expect(
      within(group).getByRole("radio", { name: t("qada.settings.lead.month") })
    ).toBeSelected();
  });

  it("writes a lead time as it is chosen", async () => {
    mockQada.reminderType = QADA_REMINDER_TYPE.RAMADAN;
    await renderScreen();

    await choose("qada.settings.lead.twoWeeks");

    expect(mockQada.updateSettings).toHaveBeenCalledWith({
      reminder_days: QADA_LEAD_DAYS.TWO_WEEKS,
    });
    expect(screen.getByRole("radio", { name: t("qada.settings.lead.twoWeeks") })).toBeSelected();
  });

  it("keeps a stored lead time outside the four as a fifth choice", async () => {
    Object.assign(mockQada, { reminderType: QADA_REMINDER_TYPE.RAMADAN, reminderDays: 45 });
    await renderScreen();
    const stored = t("qada.settings.leadDays", { count: 45 });
    expect(screen.getByRole("radio", { name: stored })).toBeSelected();

    await choose("qada.settings.lead.week");

    expect(within(radioGroup("qada.settings.startReminding")).getAllByRole("radio")).toHaveLength(
      5
    );
    expect(screen.getByRole("radio", { name: stored })).not.toBeSelected();
  });

  it("hides the count at once, and in the preview with it", async () => {
    mockQada.reminderType = QADA_REMINDER_TYPE.RAMADAN;
    await renderScreen();
    expect(screen.getByText(/4 missed fasts/)).toBeOnTheScreen();

    await userEvent.press(
      screen.getByRole("switch", { name: new RegExp(`^${t("qada.settings.hideCount")}`) })
    );

    expect(mockQada.updateSettings).toHaveBeenCalledWith({ privacy_mode: 1 });
    expect(screen.queryByText(/4 missed fasts/)).toBeNull();
    expect(screen.getByText(t("notification.qada.bodyPrivacyRamadan"))).toBeOnTheScreen();
  });

  it.each([
    ["a bundled sound", () => getSoundChoices("qada", [], t)[0]!],
    ["a custom sound", () => ({ value: mockCustomSound.id, label: mockCustomSound.name })],
  ])("writes %s and vibration as they change", async (_kind, sound) => {
    const { value, label } = sound();
    mockQada.reminderType = QADA_REMINDER_TYPE.RAMADAN;
    await renderScreen();

    await userEvent.press(
      screen.getByRole("button", { name: new RegExp(`^${t("notification.sound")}, `) })
    );
    await userEvent.press(screen.getByRole("radio", { name: label }));
    await userEvent.press(screen.getByRole("switch", { name: t("notification.vibration") }));

    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "sound", value);
    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "vibration", false);
    expect(screen.getByRole("switch", { name: t("notification.vibration") })).not.toBeChecked();
  });

  it("speaks the chosen date on the date row, and warns when it has passed", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    holdCustomDate("2020-03-05T12:00:00.000Z");
    await renderScreen();

    expect(
      screen.getByRole("button", { name: new RegExp(`^${t("qada.reminderDate")}.*2020`) })
    ).toBeOnTheScreen();
    expect(screen.getByText(t("qada.dateInPast"))).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith(t("qada.dateInPast"));
  });

  it("asks for a date while none is chosen", async () => {
    holdCustomDate(null);
    await renderScreen();

    expect(dateRow(t("qada.selectDate"))).toBeOnTheScreen();
  });

  it("writes the date type at once, then each picked date", async () => {
    const picked = new Date(2099, 2, 5, 12);
    await renderScreen();

    await choose("qada.settings.onDate");
    expect(mockQada.updateSettings).toHaveBeenLastCalledWith({
      reminder_type: QADA_REMINDER_TYPE.CUSTOM,
      custom_date: null,
    });
    await userEvent.press(dateRow(t("qada.selectDate")));
    await act(() => screen.getByTestId("date-picker").props.onValueChange({}, picked));
    await userEvent.press(screen.getByRole("button", { name: t("common.confirm") }));

    expect(mockQada.updateSettings).toHaveBeenLastCalledWith({ custom_date: picked.toISOString() });
    expect(screen.queryByText(t("qada.dateInPast"))).toBeNull();
  });

  // A passed date would fire every day; it is read against the clock at the write.
  it.each([
    ["has passed", "2030-06-15T10:01:00Z", null],
    ["is still ahead", "2030-06-15T09:30:00Z", "2030-06-15T12:00:00.000Z"],
  ])("writes a held date with the date type only while it %s", async (_when, at, written) => {
    const user = atPlace("UTC", "2030-06-15T09:00:00Z");
    Object.assign(mockQada, {
      reminderType: QADA_REMINDER_TYPE.RAMADAN,
      customDate: "2030-06-15T12:00:00.000Z",
    });
    await renderScreen();

    jest.setSystemTime(new Date(at));
    await user.press(screen.getByRole("radio", { name: t("qada.settings.onDate") }));

    expect(mockQada.updateSettings).toHaveBeenCalledWith({
      reminder_type: QADA_REMINDER_TYPE.CUSTOM,
      custom_date: written,
    });
    expect(screen.queryByText(t("qada.dateInPast"))).toBeNull();
  });

  // The picker starts at tomorrow on the place's calendar, not the phone's.
  it("offers no date before tomorrow in the place's time zone", async () => {
    // 09:00 UTC is 23:00 on the 15th in Kiritimati.
    const user = atPlace("Pacific/Kiritimati", "2030-06-15T09:00:00Z");
    holdCustomDate(null);
    await renderScreen();

    const picker = await openPicker(user);

    expect(dayOf(picker.props.minimumDate)).toEqual([2030, 5, 16]);
    expect(picker.props.value).toBe(picker.props.minimumDate);
  });

  it("opens the picker on a held date still ahead", async () => {
    const user = atPlace("UTC", "2030-06-15T09:00:00Z");
    holdCustomDate("2030-06-20T12:00:00.000Z");
    await renderScreen();

    const picker = await openPicker(user);

    expect(picker.props.value.toISOString()).toBe("2030-06-20T12:00:00.000Z");
  });

  // Today before the reminder hour can still fire, but the picker offers
  // only tomorrow on, so it opens on its first date.
  it("keeps a held date of today before 10:00, the picker opening on tomorrow", async () => {
    const user = atPlace("UTC", "2030-06-15T09:00:00Z");
    holdCustomDate("2030-06-15T12:00:00.000Z");
    await renderScreen();

    expect(screen.queryByText(t("qada.dateInPast"))).toBeNull();
    const picker = await openPicker(user);
    expect(picker.props.value).toBe(picker.props.minimumDate);
  });

  // A picker may hand back the day at midnight; on a phone ahead of the place
  // that instant falls on the place's day before.
  it("stores a picked day at midday, so the place reads the same day", async () => {
    const user = atPlace("America/Los_Angeles", "2030-06-15T09:00:00Z");
    holdCustomDate(null);
    await renderScreen();

    const picker = await openPicker(user);
    await act(() => picker.props.onValueChange({}, new Date(2030, 6, 5, 0, 0)));
    await user.press(screen.getByRole("button", { name: t("common.confirm") }));

    const saved = mockQada.updateSettings.mock.calls.at(-1)![0].custom_date!;
    expect(saved).toBe(new Date(2030, 6, 5, 12).toISOString());
    expect(formatInTimeZone(saved, "America/Los_Angeles", "yyyy-MM-dd")).toBe("2030-07-05");
  });
});

// The scheduler books from the stored settings; the screen previews what it shows.
describe("Qada settings preview", () => {
  const { RAMADAN, CUSTOM } = QADA_REMINDER_TYPE;
  // In the calendar model 1 Ramadan 1448 is 7 February 2027.
  const NOW = "2027-01-28T09:00:00Z";
  const AHEAD = "2027-02-01T12:00:00.000Z";
  const PASSED = "2027-01-20T12:00:00.000Z";

  /** The body the scheduler books for what the store holds, or null for none. */
  const bookedBody = async () => {
    mockStoredSettings.mockResolvedValue({
      reminder_type: mockQada.reminderType,
      reminder_days: mockQada.reminderDays,
      custom_date: mockQada.customDate,
      privacy_mode: mockQada.privacyMode ? 1 : 0,
    });
    await scheduleQadaNotifications(t, useNotificationStore.getState().settings);
    const once = mockBookOnce.mock.calls.map(([, content]) => content.body);
    const daily = mockBookDaily.mock.calls.map(([, , content]) => content.body);
    return [...once, ...daily][0] ?? null;
  };
  const previewTitle = () => screen.queryByText(t("qada.notificationPreview"));

  const KINDS = [
    ["before Ramadan, still to start", { reminderType: RAMADAN, reminderDays: 7 }],
    ["before Ramadan, already daily", { reminderType: RAMADAN, reminderDays: 30 }],
    ["on a date ahead", { reminderType: CUSTOM, customDate: AHEAD }],
    ["on a date that passed, now daily", { reminderType: CUSTOM, customDate: PASSED }],
  ] as const;

  describe.each(KINDS)("%s", (_kind, held) => {
    describe.each([false, true])("with the count hidden: %s", (privacyMode) => {
      it.each(
        [AppLocale.EN, AppLocale.AR].flatMap((locale) =>
          [1, 2, 3, 11, 100].map((remaining) => [locale, remaining] as const)
        )
      )("reads as the booked reminder, in %s for %i", async (locale, remaining) => {
        atPlace("UTC", NOW);
        await act(() => i18n.changeLanguage(locale));
        useAppStore.setState({ locale });
        Object.assign(mockQada, held, { privacyMode, remaining });

        const body = await bookedBody();
        await renderScreen();

        expect(body).toEqual(expect.any(String));
        expect(previewTitle()).toBeOnTheScreen();
        expect(screen.getByText(body!)).toBeOnTheScreen();
      });
    });
  });

  it("counts the days from now once the Ramadan reminder repeats daily", async () => {
    atPlace("UTC", NOW);
    Object.assign(mockQada, { reminderType: RAMADAN, reminderDays: 30 });
    await renderScreen();

    expect(
      screen.getByText("Ramadan begins in 10 days. You have 4 missed fasts to make up.")
    ).toBeOnTheScreen();
  });

  it.each([
    ["nothing is owed", NOW, { reminderType: CUSTOM, customDate: AHEAD, remaining: 0 }],
    ["no date is chosen", NOW, { reminderType: CUSTOM, customDate: null }],
    ["it is 1 Ramadan", "2027-02-07T11:00:00Z", { reminderType: RAMADAN, reminderDays: 7 }],
    ["no lead time is stored", NOW, { reminderType: RAMADAN, reminderDays: null }],
    ["the stored lead time is 0", NOW, { reminderType: RAMADAN, reminderDays: 0 }],
    ["reminders are off, before Ramadan", NOW, { reminderType: RAMADAN }, false],
    ["reminders are off, on a date", NOW, { reminderType: CUSTOM, customDate: AHEAD }, false],
  ])("shows no preview when none is booked: %s", async (_why, now, held, enabled = true) => {
    atPlace("UTC", now);
    Object.assign(mockQada, held);
    holdQadaDefault({ enabled });

    const body = await bookedBody();
    await renderScreen();

    expect(body).toBeNull();
    expect(previewTitle()).toBeNull();
  });
});

describe("Qada settings with no stored lead time", () => {
  it("previews the lead time that choosing Ramadan writes", async () => {
    const user = atPlace("UTC", "2026-12-16T09:00:00Z");
    mockQada.reminderDays = null;
    holdQadaDefault({ enabled: false });
    await renderScreen();

    await user.press(screen.getByRole("radio", { name: t("qada.settings.beforeRamadan") }));

    expect(mockQada.updateSettings).toHaveBeenCalledWith({
      reminder_type: QADA_REMINDER_TYPE.RAMADAN,
      reminder_days: QADA_LEAD_DAYS.MONTH,
    });
    expect(
      screen.getByText("Ramadan begins in 30 days. You have 4 missed fasts to make up.")
    ).toBeOnTheScreen();
  });
});

describe("Qada settings date picker", () => {
  const PLATFORM = Platform.OS;
  const confirm = () => screen.queryByRole("button", { name: t("common.confirm") });
  const wheel = () => screen.getByTestId("date-picker");
  const turn = (to: Date) => act(() => wheel().props.onValueChange({}, to));
  const writtenDates = () =>
    mockQada.updateSettings.mock.calls.filter(([saved]) => "custom_date" in saved);

  beforeEach(() => holdCustomDate(null));
  afterEach(() => {
    Platform.OS = PLATFORM;
  });

  it("holds the turned wheel on iOS and writes the date it rests on at Confirm", async () => {
    await renderScreen();
    await userEvent.press(dateRow(t("qada.selectDate")));

    await turn(new Date(2099, 2, 5, 12));
    await turn(new Date(2099, 2, 9, 12));
    expect(writtenDates()).toEqual([]);
    await userEvent.press(confirm()!);

    expect(writtenDates()).toEqual([[{ custom_date: new Date(2099, 2, 9, 12).toISOString() }]]);
    expect(screen.queryByTestId("date-picker")).toBeNull();
  });

  it("writes a turned wheel when the date row closes it, and an untouched one not at all", async () => {
    await renderScreen();
    await userEvent.press(dateRow(t("qada.selectDate")));
    await userEvent.press(dateRow(t("qada.selectDate")));
    expect(writtenDates()).toEqual([]);

    await userEvent.press(dateRow(t("qada.selectDate")));
    await turn(new Date(2099, 2, 5, 12));
    await userEvent.press(dateRow(t("qada.selectDate")));

    expect(writtenDates()).toEqual([[{ custom_date: new Date(2099, 2, 5, 12).toISOString() }]]);
  });

  it("writes nothing on iOS when Confirm keeps the stored date", async () => {
    holdCustomDate(new Date(2099, 2, 5, 12).toISOString());
    await renderScreen();

    await openPicker(userEvent.setup());
    await userEvent.press(confirm()!);

    expect(writtenDates()).toEqual([]);
    expect(screen.queryByTestId("date-picker")).toBeNull();
  });

  // The stored date lags a write in flight; the latest pick is what must land.
  it("writes the stored date back when it is picked while another date is saving", async () => {
    const stored = new Date(2099, 2, 5, 12);
    const other = new Date(2099, 2, 9, 12);
    holdCustomDate(stored.toISOString());
    let finish: (written: boolean) => void = () => {};
    mockQada.updateSettings.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (finish = resolve))
    );
    await renderScreen();

    await openPicker(userEvent.setup());
    await turn(other);
    await userEvent.press(confirm()!);
    await openPicker(userEvent.setup());
    await turn(stored);
    await userEvent.press(confirm()!);
    await act(async () => finish(true));

    expect(writtenDates()).toEqual([
      [{ custom_date: other.toISOString() }],
      [{ custom_date: stored.toISOString() }],
    ]);
  });

  it("closes the picker and drops the turned wheel when the reminder type changes", async () => {
    await renderScreen();
    await userEvent.press(dateRow(t("qada.selectDate")));
    await turn(new Date(2099, 2, 9, 12));

    await choose("qada.settings.beforeRamadan");
    await choose("qada.settings.onDate");

    expect(screen.queryByTestId("date-picker")).toBeNull();
    await userEvent.press(dateRow(t("qada.selectDate")));
    expect(wheel().props.value).toEqual(wheel().props.minimumDate);
  });

  it("writes the Android dialog's date when it is set, and nothing when it is dismissed", async () => {
    Platform.OS = PlatformType.ANDROID;
    await renderScreen();

    await userEvent.press(dateRow(t("qada.selectDate")));
    expect(confirm()).toBeNull();
    await act(() => wheel().props.onDismiss());
    expect(writtenDates()).toEqual([]);
    expect(screen.queryByTestId("date-picker")).toBeNull();

    await userEvent.press(dateRow(t("qada.selectDate")));
    await turn(new Date(2099, 2, 5, 12));

    expect(writtenDates()).toEqual([[{ custom_date: new Date(2099, 2, 5, 12).toISOString() }]]);
    expect(screen.queryByTestId("date-picker")).toBeNull();
  });
});

describe("Qada settings delete all", () => {
  const deleteAll = () => screen.queryByRole("button", { name: t("qada.settings.deleteAll") });

  it("offers no Delete all Qada data while there is none", async () => {
    await renderScreen();

    expect(deleteAll()).toBeNull();
  });

  it("offers Delete all Qada data as the last row while days are owed", async () => {
    mockQada.totalMissed = 3;
    await renderScreen();

    expect(deleteAll()).toBeOnTheScreen();
  });

  it("asks a screen reader's person, then deletes and reloads", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockQada.totalCompleted = 2;
    await renderScreen();

    await act(() => fireEvent(deleteAll()!, "accessibilityTap"));

    expect(alert).toHaveBeenCalledWith(
      t("qada.settings.deleteAll"),
      t("qada.dangerZone.resetDescription"),
      expect.any(Array)
    );
    expect(mockQada.resetAll).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.style === "destructive")!.onPress!());

    expect(mockQada.resetAll).toHaveBeenCalledTimes(1);
    expect(mockQada.loadData).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });
});

describe("Qada reminder settings without notifications", () => {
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
  ])("shows one note in place of the reminder when %s", async (status, body, action) => {
    mockPermission.status = status;
    Object.assign(mockQada, { reminderType: QADA_REMINDER_TYPE.RAMADAN });
    await renderScreen();

    expect(screen.getByText(t(body))).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: t(action) })).toBeOnTheScreen();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.queryByText(t("qada.settings.startReminding"))).toBeNull();
    expect(screen.queryByText(t("notification.sound"))).toBeNull();
    expect(screen.queryByRole("button", { name: t("common.save") })).toBeNull();
    expect(mockUpdateDefault).not.toHaveBeenCalled();
  });
});

/**
 * @jest-environment ./src/test-helpers/newYorkEnvironment.js
 */
// The phone sits in New York, ahead of Los Angeles, for the midday test.
// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import QadaSettings from "@/app/settings/qada";
import { AccessibilityInfo } from "react-native";
import { act, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { formatInTimeZone } from "date-fns-tz";
import { PermissionStatus } from "expo-notifications";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { SYSTEM_SOUND } from "@/constants/Notification";
import { QADA_REMINDER_TYPE } from "@/constants/Qada";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { initialLocationDetails } from "@/types/location";
import { ThemeProvider } from "@/test-helpers/theme";
import type { CustomSound } from "@/types/customSound";
import { getSoundChoices } from "@/utils/sound";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("@/components/ui/hold-to-confirm/Fill", () => ({ Fill: () => null }));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn(async () => {}) }));

// The phone's answer, set per test; allowed unless a test says otherwise.
const mockPermission: { status: PermissionStatus } = { status: PermissionStatus.GRANTED };
jest.mock("@/hooks/useNotificationPermission", () => ({
  useNotificationPermission: () => mockPermission.status,
}));

type Saved = { reminder_type: string; custom_date: string | null };
const mockQada = {
  reminderType: QADA_REMINDER_TYPE.NONE as string,
  reminderDays: 30,
  customDate: null as string | null,
  privacyMode: false,
  totalMissed: 0,
  totalCompleted: 0,
  updateSettings: jest.fn(async (_settings: Saved) => true),
  getRemaining: () => 4,
  resetAll: jest.fn(async () => {}),
  loadData: jest.fn(async () => {}),
};

jest.mock("expo-router", () => {
  const actual = jest.requireActual("expo-router");
  return { ...actual, router: { ...actual.router, back: () => mockBack() } };
});
// The real store opens SQLite and reaches the notification scheduler.
jest.mock("@/stores/qada", () => ({ useQadaStore: () => mockQada }));
const mockUpdateDefault = jest.fn(async (..._args: unknown[]) => {});
jest.mock("@/stores/notification", () => {
  const { SYSTEM_SOUND } = jest.requireActual("@/constants/Notification");
  const state = {
    settings: { defaults: { qada: { sound: SYSTEM_SOUND, vibration: true, enabled: false } } },
    updateDefault: (...args: unknown[]) => mockUpdateDefault(...args),
  };
  const useNotificationStore = () => state;
  useNotificationStore.getState = () => state;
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
const save = () => screen.getByRole("button", { name: t("common.save") });
const choose = (key: string) => userEvent.press(screen.getByRole("radio", { name: t(key) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission.status = PermissionStatus.GRANTED;
  useAppStore.setState({ locale: AppLocale.EN });
  Object.assign(mockQada, { reminderType: QADA_REMINDER_TYPE.NONE, customDate: null });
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
const holdCustomDate = (customDate: string) =>
  Object.assign(mockQada, { reminderType: QADA_REMINDER_TYPE.CUSTOM, customDate });
const openPicker = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.press(screen.getByRole("button", { name: new RegExp(`^${t("qada.customDate")}`) }));
  return screen.getByTestId("date-picker");
};
const dayOf = (date: Date) => [date.getFullYear(), date.getMonth(), date.getDate()];

describe("Qada reminder settings", () => {
  it("offers the reminder types as one named choice, the stored one selected", async () => {
    await renderScreen();

    const group = screen
      .getAllByLabelText(t("qada.reminderType"))
      .find((node) => node.props.accessibilityRole === "radiogroup")!;
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(within(group).getByRole("radio", { name: t("qada.reminderNone") })).toBeSelected();
    expect(screen.getByRole("header", { name: t("qada.reminderType") })).toBeOnTheScreen();
  });

  it("saves the chosen type with its sound and vibration, then goes back", async () => {
    await renderScreen();
    await choose("qada.reminderRamadan");

    await userEvent.press(save());

    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "enabled", true);
    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "sound", SYSTEM_SOUND);
    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "vibration", true);
    expect(mockQada.updateSettings).toHaveBeenCalledWith({
      reminder_type: QADA_REMINDER_TYPE.RAMADAN,
      reminder_days: 30,
      custom_date: null,
      privacy_mode: 0,
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("titles the sound section as a header and draws privacy and vibration as switches", async () => {
    await renderScreen();
    await choose("qada.reminderRamadan");

    expect(
      screen.getByRole("header", { name: t("notification.soundAndVibration") })
    ).toBeOnTheScreen();
    expect(
      screen.getByRole("switch", { name: new RegExp(`^${t("qada.privacyMode")}`) })
    ).not.toBeChecked();
    expect(screen.getByRole("switch", { name: t("notification.vibration") })).toBeChecked();
  });

  it("stores privacy mode once its row is pressed", async () => {
    await renderScreen();
    await choose("qada.reminderRamadan");

    await userEvent.press(
      screen.getByRole("switch", { name: new RegExp(`^${t("qada.privacyMode")}`) })
    );
    await userEvent.press(save());

    expect(mockQada.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ privacy_mode: 1 })
    );
  });

  it("says an out-of-range day count, and on the field itself", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderScreen();
    await choose("qada.reminderRamadan");
    const field = screen.getByLabelText(t("qada.daysBeforeRamadan"));

    // Erase the 30 and type 400, still in the field: a blur puts an
    // out-of-range count back to 30.
    await userEvent.type(field, "{Backspace}{Backspace}400", { skipBlur: true });

    const error = t("qada.daysError", { min: "1", max: "365" });
    expect(screen.getByText(error)).toBeOnTheScreen();
    expect(screen.getByLabelText(t("qada.daysBeforeRamadan"))).toHaveProp(
      "accessibilityHint",
      error
    );
    expect(announce).toHaveBeenCalledWith(error);
    expect(save()).toBeDisabled();
  });

  it("writes the day count's placeholder in the reader's digits", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    await renderScreen();
    await choose("qada.reminderRamadan");

    expect(screen.getByLabelText(t("qada.daysBeforeRamadan"))).toHaveProp("placeholder", "٣٠");
  });

  it("speaks the chosen date on the date button, and warns when it has passed", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    Object.assign(mockQada, {
      reminderType: QADA_REMINDER_TYPE.CUSTOM,
      customDate: "2020-03-05T12:00:00.000Z",
    });
    await renderScreen();

    expect(
      screen.getByRole("button", { name: new RegExp(`^${t("qada.customDate")}.*2020`) })
    ).toBeOnTheScreen();
    expect(screen.getByText(t("qada.dateInPast"))).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith(t("qada.dateInPast"));
  });

  it("asks for a date while none is chosen", async () => {
    Object.assign(mockQada, { reminderType: QADA_REMINDER_TYPE.CUSTOM, customDate: null });
    await renderScreen();

    expect(
      screen.getByRole("button", {
        name: t("a11y.join", { first: t("qada.customDate"), second: t("qada.selectDate") }),
      })
    ).toBeOnTheScreen();
  });

  it("keeps Save's name while it saves", async () => {
    let finish = (_saved: boolean) => {};
    mockQada.updateSettings.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (finish = resolve))
    );
    await renderScreen();

    await userEvent.press(save());

    expect(save()).toBeOnTheScreen();
    await act(async () => finish(true));
  });

  it("saves a picked date with the custom type", async () => {
    const picked = new Date(2099, 2, 5, 12);
    await renderScreen();
    await choose("qada.reminderCustom");

    await userEvent.press(
      screen.getByRole("button", {
        name: t("a11y.join", { first: t("qada.customDate"), second: t("qada.selectDate") }),
      })
    );
    await act(() => screen.getByTestId("date-picker").props.onValueChange({}, picked));
    await userEvent.press(save());

    expect(screen.queryByText(t("qada.dateInPast"))).toBeNull();
    expect(mockQada.updateSettings).toHaveBeenCalledWith({
      reminder_type: QADA_REMINDER_TYPE.CUSTOM,
      reminder_days: null,
      custom_date: picked.toISOString(),
      privacy_mode: 0,
    });
  });

  // A held date that has passed cannot fire as a one-time reminder.
  it("holds Save back while a held date has passed, and says so", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    Object.assign(mockQada, {
      reminderType: QADA_REMINDER_TYPE.CUSTOM,
      customDate: "2020-03-05T12:00:00.000Z",
    });
    await renderScreen();

    expect(screen.getByText(t("qada.dateInPast"))).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith(t("qada.dateInPast"));
    expect(save()).toBeDisabled();
  });

  it.each([QADA_REMINDER_TYPE.NONE, QADA_REMINDER_TYPE.RAMADAN])(
    "lets Save through once %s replaces a passed custom date",
    async (type) => {
      Object.assign(mockQada, {
        reminderType: QADA_REMINDER_TYPE.CUSTOM,
        customDate: "2020-03-05T12:00:00.000Z",
      });
      await renderScreen();
      expect(save()).toBeDisabled();

      await userEvent.press(
        screen.getByRole("radio", {
          name: t(type === QADA_REMINDER_TYPE.NONE ? "qada.reminderNone" : "qada.reminderRamadan"),
        })
      );

      expect(screen.queryByText(t("qada.dateInPast"))).toBeNull();
      expect(save()).toBeEnabled();
      await userEvent.press(save());
      expect(mockQada.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ reminder_type: type, custom_date: null })
      );
    }
  );

  // The picker starts at tomorrow on the place's calendar, not the phone's.
  it("offers no date before tomorrow in the place's time zone", async () => {
    // 09:00 UTC is 23:00 on the 15th in Kiritimati.
    const user = atPlace("Pacific/Kiritimati", "2030-06-15T09:00:00Z");
    await renderScreen();
    await choose("qada.reminderCustom");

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
    expect(save()).toBeEnabled();
    const picker = await openPicker(user);
    expect(picker.props.value).toBe(picker.props.minimumDate);
  });

  it("holds the save back once the reminder hour passes while the screen is open", async () => {
    const user = atPlace("UTC", "2030-06-15T09:59:00Z");
    holdCustomDate("2030-06-15T12:00:00.000Z");
    await renderScreen();
    expect(save()).toBeEnabled();

    jest.setSystemTime(new Date("2030-06-15T10:01:00Z"));
    await user.press(save());

    expect(mockQada.updateSettings).not.toHaveBeenCalled();
    expect(screen.getByText(t("qada.dateInPast"))).toBeOnTheScreen();
    expect(save()).toBeDisabled();
  });

  // The block follows the clock, not a verdict kept from the press.
  it("opens Save again once the clock reads before the reminder hour", async () => {
    const user = atPlace("UTC", "2030-06-15T09:59:00Z");
    holdCustomDate("2030-06-15T12:00:00.000Z");
    await renderScreen();
    jest.setSystemTime(new Date("2030-06-15T10:01:00Z"));
    await user.press(save());
    expect(save()).toBeDisabled();

    jest.setSystemTime(new Date("2030-06-15T09:30:00Z"));
    await user.press(screen.getByRole("radio", { name: t("qada.reminderNone") }));
    await user.press(screen.getByRole("radio", { name: t("qada.reminderCustom") }));

    expect(screen.queryByText(t("qada.dateInPast"))).toBeNull();
    expect(save()).toBeEnabled();
    await user.press(save());
    expect(mockQada.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ custom_date: "2030-06-15T12:00:00.000Z" })
    );
  });

  // A picker may hand back the day at midnight; on a phone ahead of the place
  // that instant falls on the place's day before.
  it("stores a picked day at midday, so the place reads the same day", async () => {
    const user = atPlace("America/Los_Angeles", "2030-06-15T09:00:00Z");
    await renderScreen();
    await choose("qada.reminderCustom");

    const picker = await openPicker(user);
    await act(() => picker.props.onValueChange({}, new Date(2030, 6, 5, 0, 0)));
    await user.press(save());

    const saved = mockQada.updateSettings.mock.calls[0]![0].custom_date!;
    expect(saved).toBe(new Date(2030, 6, 5, 12).toISOString());
    expect(formatInTimeZone(saved, "America/Los_Angeles", "yyyy-MM-dd")).toBe("2030-07-05");
  });

  it.each([
    ["a bundled sound", () => getSoundChoices("qada", [], t)[0]!],
    ["a custom sound", () => ({ value: mockCustomSound.id, label: mockCustomSound.name })],
  ])("saves %s with vibration off", async (_kind, sound) => {
    const { value, label } = sound();
    await renderScreen();
    await choose("qada.reminderRamadan");

    await userEvent.press(
      screen.getByRole("button", { name: new RegExp(`^${t("notification.sound")}, `) })
    );
    await userEvent.press(screen.getByRole("radio", { name: label }));
    await userEvent.press(screen.getByRole("switch", { name: t("notification.vibration") }));
    await userEvent.press(save());

    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "sound", value);
    expect(mockUpdateDefault).toHaveBeenCalledWith("qada", "vibration", false);
  });

  // Leaving the day count for another type hides its error, so Save opens again.
  it("lets Save through once another type hides an out-of-range count", async () => {
    await renderScreen();
    await choose("qada.reminderRamadan");
    await userEvent.type(
      screen.getByLabelText(t("qada.daysBeforeRamadan")),
      "{Backspace}{Backspace}400",
      { skipBlur: true }
    );
    expect(save()).toBeDisabled();

    await choose("qada.reminderNone");

    expect(save()).toBeEnabled();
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
    expect(screen.queryByText(t("qada.daysBeforeRamadan"))).toBeNull();
    expect(screen.queryByText(t("notification.sound"))).toBeNull();
    expect(screen.queryByRole("button", { name: t("common.save") })).toBeNull();
    expect(mockUpdateDefault).not.toHaveBeenCalled();
  });
});

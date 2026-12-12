import { PermissionStatus } from "expo-notifications";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { RemindersTab } from "@/components/quran/library/RemindersTab";
import i18n from "@/localization/i18n";
import { useQuranRemindersStore } from "@/stores/quranReminders";
import { renderWithTheme } from "@/test-helpers/theme";

// The phone's answer, set per test; allowed unless a test says otherwise.
const mockPermission: { status: PermissionStatus } = { status: PermissionStatus.GRANTED };
jest.mock("@/hooks/useNotificationPermission", () => ({
  useNotificationPermission: () => mockPermission.status,
}));
jest.mock("@/utils/reminders/rearmReminders", () => ({ rearmReminders: jest.fn() }));
jest.mock("@/components/quran/sheets/ReminderTimeSheet", () => ({ ReminderTimeSheet: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const t = i18n.t.bind(i18n);
const toggle = () => screen.queryByRole("switch", { name: t("a11y.quran.reminders.toggle") });

afterEach(() => {
  mockPermission.status = PermissionStatus.GRANTED;
});

describe("Quran reminders", () => {
  it("lists each reminder with its switch when notifications are allowed", async () => {
    await renderWithTheme(<RemindersTab />);

    expect(toggle()).toBeOnTheScreen();
    expect(screen.queryByText(t("alerts.permission.reminders.notAsked"))).toBeNull();
  });

  it("turns a reminder on without asking again", async () => {
    const setEnabled = jest.fn(async () => {});
    await renderWithTheme(<RemindersTab />);
    // After render: the persisted store's hydration would replace it.
    await act(() => useQuranRemindersStore.setState({ setEnabled }));

    // A switch flips by value; a press alone sends no value in tests.
    await fireEvent(toggle()!, "valueChange", true);

    expect(setEnabled).toHaveBeenCalledWith(expect.any(String), true);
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
  ])("shows one note in place of the reminders when %s", async (status, body, action) => {
    mockPermission.status = status;
    await renderWithTheme(<RemindersTab />);

    expect(screen.getByText(t(body))).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: t(action) })).toBeOnTheScreen();
    expect(toggle()).toBeNull();
  });
});

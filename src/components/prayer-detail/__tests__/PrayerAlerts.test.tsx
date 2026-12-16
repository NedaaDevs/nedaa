import { screen, userEvent } from "@testing-library/react-native";
import { PermissionStatus } from "expo-notifications";
import { AccessibilityInfo, Platform } from "react-native";

import { PrayerAlerts } from "@/components/prayer-detail/PrayerAlerts";
import { PRAYER_ID } from "@/constants/Prayer";
import { PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useNotificationStore } from "@/stores/notification";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import { openPhoneNotificationSettings } from "@/utils/notificationAccess";
import { scheduleAllNotifications } from "@/utils/notificationScheduler";
import { checkPermissions, requestNotificationPermission } from "@/utils/notifications";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("@/utils/notifications", () => ({
  cancelAllScheduledNotifications: jest.fn(),
  checkPermissions: jest.fn(),
  requestNotificationPermission: jest.fn(),
}));
jest.mock("@/utils/notificationAccess", () => ({
  ...jest.requireActual("@/utils/notificationAccess"),
  openPhoneNotificationSettings: jest.fn(),
}));
jest.mock("@/utils/notificationScheduler", () => ({
  scheduleAllNotifications: jest.fn(() => Promise.resolve({ success: true, scheduledCount: 0 })),
  shouldReschedule: jest.fn(() => false),
}));
jest.mock("@/utils/customSoundManager", () => ({ buildUsedSoundsSet: jest.fn(() => new Set()) }));
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    flush: jest.fn(),
    getSettings: jest.fn(() => Promise.resolve(null)),
    getRemainingCount: jest.fn(() => Promise.resolve(0)),
  },
}));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: jest.fn(() => ({ locationDetails: { timezone: "UTC" } })) },
}));
jest.mock("@/stores/prayerTimes", () => ({
  __esModule: true,
  default: { getState: jest.fn(() => ({ twoWeeksTimings: [] })) },
}));
jest.mock("@/services/audio/previewPlayer", () => ({
  playPreview: jest.fn(() => Promise.resolve()),
  stopPreview: jest.fn(() => Promise.resolve()),
  addPreviewListener: jest.fn(() => () => {}),
}));
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useRouter: () => ({ push: jest.fn() }),
}));

const PRAYER = PRAYER_ID.FAJR;
const INITIAL_SETTINGS = useNotificationStore.getState().settings;

const ATHAN = i18n.t("prayerDetail.athan.title");
const ALLOW = i18n.t("alerts.permission.allow");
const OPEN_SETTINGS = i18n.t("notification.permission.openSettings");

const permissionIs = (status: PermissionStatus) =>
  jest.mocked(checkPermissions).mockResolvedValue({ status } as never);

const athan = () => screen.queryByRole("switch", { name: new RegExp(`^${ATHAN}`) });

beforeEach(() => {
  // Call counts stay per test; implementations stay as each test sets them.
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  useNotificationStore.setState({
    settings: { ...INITIAL_SETTINGS, overrides: {} },
    pendingReschedule: false,
    batchDepth: 0,
  });
});

describe("PrayerAlerts", () => {
  it("shows the alerts once notifications are allowed", async () => {
    permissionIs(PermissionStatus.GRANTED);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);

    expect(await screen.findByRole("switch", { name: new RegExp(`^${ATHAN}`) })).toBeOnTheScreen();
    expect(screen.queryByText(i18n.t("alerts.permission.notAsked.title"))).not.toBeOnTheScreen();
  });

  it("puts one panel in their place before the phone has asked", async () => {
    permissionIs(PermissionStatus.UNDETERMINED);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);

    expect(await screen.findByText(i18n.t("alerts.permission.notAsked.title"))).toBeOnTheScreen();
    expect(screen.getByText(i18n.t("alerts.permission.notAsked.body"))).toBeOnTheScreen();
    expect(athan()).not.toBeOnTheScreen();
  });

  it("asks in place, then shows the alerts once allowed", async () => {
    permissionIs(PermissionStatus.UNDETERMINED);
    jest
      .mocked(requestNotificationPermission)
      .mockResolvedValue({ status: PermissionStatus.GRANTED } as never);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);
    const allow = await screen.findByRole("button", { name: ALLOW });

    permissionIs(PermissionStatus.GRANTED);
    await userEvent.setup().press(allow);

    expect(requestNotificationPermission).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("switch", { name: new RegExp(`^${ATHAN}`) })).toBeOnTheScreen();
  });

  // Nothing else books on a granted answer, so the ask books at once.
  it("books the alerts once allowed", async () => {
    permissionIs(PermissionStatus.UNDETERMINED);
    jest
      .mocked(requestNotificationPermission)
      .mockResolvedValue({ status: PermissionStatus.GRANTED } as never);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);
    const allow = await screen.findByRole("button", { name: ALLOW });

    permissionIs(PermissionStatus.GRANTED);
    await userEvent.setup().press(allow);

    expect(scheduleAllNotifications).toHaveBeenCalledTimes(1);
  });

  it("books nothing when the ask is refused", async () => {
    permissionIs(PermissionStatus.UNDETERMINED);
    jest
      .mocked(requestNotificationPermission)
      .mockResolvedValue({ status: PermissionStatus.DENIED } as never);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);
    const allow = await screen.findByRole("button", { name: ALLOW });

    permissionIs(PermissionStatus.DENIED);
    await userEvent.setup().press(allow);

    expect(scheduleAllNotifications).not.toHaveBeenCalled();
  });

  // The pressed button is gone, so the reader lands on the first alert.
  it("moves the reader to the Athan once allowed", async () => {
    const focusEvent = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    permissionIs(PermissionStatus.UNDETERMINED);
    jest
      .mocked(requestNotificationPermission)
      .mockResolvedValue({ status: PermissionStatus.GRANTED } as never);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);
    const allow = await screen.findByRole("button", { name: ALLOW });

    permissionIs(PermissionStatus.GRANTED);
    await userEvent.setup().press(allow);
    await screen.findByRole("switch", { name: new RegExp(`^${ATHAN}`) });

    expect(focusEvent.mock.lastCall?.[1]).toBe("focus");
    focusEvent.mockRestore();
  });

  it("sends a refusal to the phone's settings", async () => {
    permissionIs(PermissionStatus.DENIED);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);
    const open = await screen.findByRole("button", { name: OPEN_SETTINGS });

    await userEvent.setup().press(open);

    expect(screen.getByText(i18n.t("alerts.permission.denied.title"))).toBeOnTheScreen();
    expect(openPhoneNotificationSettings).toHaveBeenCalledTimes(1);
    expect(requestNotificationPermission).not.toHaveBeenCalled();
  });

  // The panel replaces the view only; what was set waits for the permission.
  it("leaves the stored alerts as they were", async () => {
    permissionIs(PermissionStatus.DENIED);
    const before = useNotificationStore.getState().settings;
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);
    await screen.findByRole("button", { name: OPEN_SETTINGS });

    expect(useNotificationStore.getState().settings).toEqual(before);
  });

  it("gives the panel's action a role, a name, a hint and a 44pt target", async () => {
    permissionIs(PermissionStatus.UNDETERMINED);
    await renderWithTheme(<PrayerAlerts prayerId={PRAYER} />);
    const allow = await screen.findByRole("button", { name: ALLOW });

    expect(allow.props.accessibilityHint).toBe(i18n.t("a11y.alerts.permission.allowHint"));
    expect(controlProblems()).toEqual([]);
  });
});

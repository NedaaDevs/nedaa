import { AccessibilityInfo, Alert, type AlertButton } from "react-native";
import { screen, userEvent, waitFor } from "@testing-library/react-native";

import {
  CUSTOM_ALERTS_PART,
  CustomAlertsTag,
  AlertActions,
} from "@/components/prayer-detail/CustomAlerts";
import { MessageToast } from "@/components/feedback/MessageToast";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { PRAYER_ID } from "@/constants/Prayer";
import i18n from "@/localization/i18n";
import { useNotificationStore } from "@/stores/notification";
import { controlProblems } from "@/test-helpers/controls";
import { fontSizeOf, styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { scheduleAllNotifications } from "@/utils/notificationScheduler";
import { prayerNameKey } from "@/utils/prayerName";

jest.mock("@/components/feedback/MessageToast", () => ({
  MessageToast: { showSuccess: jest.fn(), showError: jest.fn() },
}));
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("@/utils/notifications", () => ({ cancelAllScheduledNotifications: jest.fn() }));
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

const PRAYER = PRAYER_ID.FAJR;
const OTHER = PRAYER_ID.ASR;
const INITIAL_SETTINGS = useNotificationStore.getState().settings;

const TAG = i18n.t("prayerDetail.alertsHeader.custom");
const RESET = i18n.t("prayerDetail.alertsHeader.reset");

const reset = () => screen.queryByRole("button", { name: RESET });
const overrides = () => useNotificationStore.getState().settings.overrides;

const NOT_SET = i18n.t("prayerDetail.alertsNotSet");
const bookingFails = () =>
  jest
    .mocked(scheduleAllNotifications)
    .mockResolvedValueOnce({ success: false, scheduledCount: 0 });
/** The retry the failure toast offers. */
const retryOf = () => jest.mocked(MessageToast.showError).mock.lastCall?.[1]?.action;

beforeEach(() => {
  jest.clearAllMocks();
  useNotificationStore.setState({
    settings: {
      ...INITIAL_SETTINGS,
      overrides: {
        [PRAYER]: {
          [NOTIFICATION_TYPE.PRAYER]: { vibration: false },
          [NOTIFICATION_TYPE.IQAMA]: { timing: 20 },
        },
        [OTHER]: { [NOTIFICATION_TYPE.PRE_ATHAN]: { enabled: true } },
      },
    },
    pendingReschedule: false,
    batchDepth: 0,
  });
});

/** The tag, as at the section's head, then the reset, as after the groups. */
const Both = () => (
  <>
    <CustomAlertsTag prayerId={PRAYER} />
    <AlertActions prayerId={PRAYER} />
  </>
);

describe("CustomAlerts", () => {
  it("shows nothing while the prayer follows the defaults", async () => {
    useNotificationStore.setState({ settings: { ...INITIAL_SETTINGS, overrides: {} } });
    await renderWithTheme(<Both />);

    expect(screen.queryByText(TAG)).not.toBeOnTheScreen();
    expect(reset()).not.toBeOnTheScreen();
  });

  // The tag names the state in words, so colour is never its only signal.
  it("says in words that the prayer has its own alerts", async () => {
    await renderWithTheme(<Both />);

    expect(screen.getByText(TAG)).toBeOnTheScreen();
    expect(reset()).toBeOnTheScreen();
  });

  it("resets only this prayer, and says so", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderWithTheme(<Both />);

    await userEvent.setup().press(reset()!);

    expect(overrides()[PRAYER]).toBeUndefined();
    expect(overrides()[OTHER]).toEqual({ [NOTIFICATION_TYPE.PRE_ATHAN]: { enabled: true } });
    expect(announce).toHaveBeenCalledWith(i18n.t("a11y.prayerDetail.alertsHeader.resetDone"));
    expect(screen.queryByText(TAG)).not.toBeOnTheScreen();
  });

  // The settings are written; only the booking failed, and the toast says so.
  it("says the alerts were not set when the reset could not book them", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announce.mockClear();
    await renderWithTheme(<Both />);
    bookingFails();

    await userEvent.setup().press(reset()!);

    expect(overrides()[PRAYER]).toBeUndefined();
    expect(announce).not.toHaveBeenCalledWith(i18n.t("a11y.prayerDetail.alertsHeader.resetDone"));
    expect(MessageToast.showError).toHaveBeenCalledWith(NOT_SET, expect.anything());
  });

  it("books the alerts again from the failure toast", async () => {
    await renderWithTheme(<Both />);
    bookingFails();
    await userEvent.setup().press(reset()!);
    jest.mocked(scheduleAllNotifications).mockClear();

    retryOf()?.onPress();

    await waitFor(() => expect(scheduleAllNotifications).toHaveBeenCalledTimes(1));
    expect(useNotificationStore.getState().pendingReschedule).toBe(false);
  });

  // The reset is a quiet text action, not a chip or a bare word.
  it("offers the reset as a text action at reading size", async () => {
    await renderWithTheme(<Both />);

    expect(screen.getByText(RESET)).toHaveStyle({ fontSize: fontSizeOf("md") });
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderWithTheme(<Both />);

    expect(reset()!.props.accessibilityHint).toBe(
      i18n.t("a11y.prayerDetail.alertsHeader.resetHint")
    );
    expect(controlProblems()).toEqual([]);
  });

  describe("use for all prayers", () => {
    const APPLY = i18n.t("prayerDetail.alertsHeader.applyAll");
    const apply = () => screen.queryByRole("button", { name: APPLY });
    const prayer = i18n.t(prayerNameKey(PRAYER, false));

    const confirmButton = (alert: jest.SpyInstance) =>
      (alert.mock.calls[0][2] as AlertButton[]).find(
        (b) => b.text === i18n.t("prayerDetail.applyAll.confirm")
      )!;

    it("shows while another prayer has its own alerts", async () => {
      useNotificationStore.setState({
        settings: {
          ...INITIAL_SETTINGS,
          overrides: { [OTHER]: { [NOTIFICATION_TYPE.PRE_ATHAN]: { enabled: true } } },
        },
      });
      await renderWithTheme(<Both />);

      expect(apply()).toBeOnTheScreen();
      expect(reset()).not.toBeOnTheScreen();
    });

    it("counts the prayers that lose their own alerts in the confirm", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      await renderWithTheme(<Both />);

      await userEvent.setup().press(apply()!);

      expect(alert).toHaveBeenCalledWith(
        i18n.t("prayerDetail.applyAll.title", { prayer }),
        i18n.t("prayerDetail.applyAll.body", { prayer, count: 1 }),
        expect.any(Array)
      );
    });

    it("says no other prayer changes when none has its own", async () => {
      useNotificationStore.setState({
        settings: {
          ...INITIAL_SETTINGS,
          overrides: { [PRAYER]: { [NOTIFICATION_TYPE.PRAYER]: { vibration: false } } },
        },
      });
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      await renderWithTheme(<Both />);

      await userEvent.setup().press(apply()!);

      expect(alert.mock.lastCall?.[1]).toBe(i18n.t("prayerDetail.applyAll.bodyNone", { prayer }));
    });

    it("makes this prayer's alerts every prayer's, and says so", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      await renderWithTheme(<Both />);
      await userEvent.setup().press(apply()!);

      confirmButton(alert).onPress!();

      await waitFor(() => expect(MessageToast.showSuccess).toHaveBeenCalled());
      const { defaults, overrides: after } = useNotificationStore.getState().settings;
      expect(after).toEqual({});
      expect(defaults[NOTIFICATION_TYPE.PRAYER].vibration).toBe(false);
      expect(defaults[NOTIFICATION_TYPE.IQAMA].timing).toBe(20);
      expect(MessageToast.showSuccess).toHaveBeenCalledWith(i18n.t("prayerDetail.applyAll.done"));
    });

    it("says the alerts were not set, not done, when the booking fails", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      await renderWithTheme(<Both />);
      await userEvent.setup().press(apply()!);
      bookingFails();

      confirmButton(alert).onPress!();

      await waitFor(() => expect(MessageToast.showError).toHaveBeenCalled());
      expect(MessageToast.showError).toHaveBeenCalledWith(NOT_SET, expect.anything());
      expect(MessageToast.showSuccess).not.toHaveBeenCalled();
    });

    it("marks the confirm as the dangerous action", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      await renderWithTheme(<Both />);
      await userEvent.setup().press(apply()!);

      expect(confirmButton(alert).style).toBe("destructive");
    });
  });

  // Last in a Section with no padding; iOS drops touches outside a parent.
  it("keeps the reset's whole target inside its own frame", async () => {
    await renderWithTheme(<Both />);
    const link = styleOf(reset()!);
    const below = -Number(link.marginBottom);
    const aside = -Number(link.marginLeft);

    expect(below).toBeGreaterThan(0);
    expect(aside).toBeGreaterThan(0);
    expect(screen.getByTestId(CUSTOM_ALERTS_PART.ACTIONS_ROOM)).toHaveStyle({
      paddingBottom: below,
      paddingLeft: aside,
      paddingRight: aside,
    });
  });
});

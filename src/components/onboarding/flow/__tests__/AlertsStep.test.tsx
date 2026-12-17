// The four-step flow's alerts step: say what will happen, let the person hear
// and choose the athan, then ask the phone.
import { AccessibilityInfo, AppState, Platform, type AppStateStatus } from "react-native";
import { act, screen, userEvent, waitFor } from "@testing-library/react-native";

import { getPermissionsAsync, PermissionStatus } from "expo-notifications";

import { AlertsStep } from "@/components/onboarding/flow/steps/NotificationsStep";
import { APP_STATE } from "@/constants/AppState";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { ONBOARDING_PART } from "@/constants/Onboarding";
import { PRAYER_ID } from "@/constants/Prayer";
import { DEFAULT_ATHAN_SOUND, SILENT_SOUND, SOUND_ASSETS } from "@/constants/sounds";
import { AppLocale, PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useNotificationStore } from "@/stores/notification";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { controlProblems } from "@/test-helpers/controls";
import { lastPrimary, stepProps } from "@/test-helpers/onboardingStepProps";
import { never } from "@/test-helpers/promises";
import { RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { renderWithTheme } from "@/test-helpers/theme";
import type { CustomSound } from "@/types/customSound";
import { openPhoneNotificationSettings } from "@/utils/notificationAccess";
import { checkPermissions, requestNotificationPermission } from "@/utils/notifications";
import { soundPreviewManager } from "@/utils/sound";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("expo-notifications", () => ({
  ...jest.requireActual("expo-notifications"),
  getPermissionsAsync: jest.fn(),
}));
jest.mock("@/utils/notifications", () => ({
  ...jest.requireActual("@/utils/notifications"),
  checkPermissions: jest.fn(),
  requestNotificationPermission: jest.fn(),
}));

jest.mock("@/utils/notificationAccess", () => ({
  ...jest.requireActual("@/utils/notificationAccess"),
  openPhoneNotificationSettings: jest.fn(() => Promise.resolve()),
}));

const mockPlay = jest.fn<Promise<void>, [string | number]>(() => Promise.resolve());
const mockStop = jest.fn(() => Promise.resolve());
jest.mock("@/services/audio/previewPlayer", () => ({
  playPreview: (source: string | number) => mockPlay(source),
  stopPreview: () => mockStop(),
  addPreviewListener: () => () => {},
}));

const SOUND = {
  MEDINA: "medinaAthan",
  TAKBIR: "takbir",
  YASSER: "yasserAldosari",
} as const satisfies Record<string, keyof typeof SOUND_ASSETS>;
const t = i18n.t.bind(i18n);
const user = userEvent.setup();
const mockRequest = jest.mocked(requestNotificationPermission);
const mockCheck = jest.mocked(checkPermissions);
const mockAnswer = jest.mocked(getPermissionsAsync);
type Answer = Awaited<ReturnType<typeof getPermissionsAsync>>;
const phoneSays = (status: PermissionStatus, canAskAgain = status !== PermissionStatus.DENIED) => {
  mockCheck.mockResolvedValue({ status, canAskAgain });
  mockAnswer.mockResolvedValue({
    status,
    canAskAgain,
    granted: status === PermissionStatus.GRANTED,
    expires: "never",
  } as Answer);
};
/** Unasked until the request, which the phone then will not repeat. */
const refusesForGood = () =>
  mockRequest.mockImplementation(async () => {
    phoneSays(PermissionStatus.DENIED);
    return { status: PermissionStatus.DENIED };
  });
const reschedule = jest.fn(() => Promise.resolve());

const hear = () => screen.queryByRole("button", { name: t("onboarding.notifications.hearAthan") });
const stop = () => screen.queryByRole("button", { name: t("onboarding.notifications.stopAthan") });
const press = async (name: string) => user.press(screen.getByRole("button", { name }));

let appStateListeners: ((state: AppStateStatus) => void)[] = [];
const changeAppState = (state: AppStateStatus) =>
  act(async () => appStateListeners.forEach((listener) => listener(state)));

/** The picker's trigger, named by its caption and the chosen sound. */
const picker = () =>
  screen.getByRole("button", {
    name: t("a11y.join", {
      first: t("onboarding.alerts.sound"),
      second: t(
        `notification.sound.${useNotificationStore.getState().settings.defaults.prayer.sound}`
      ),
    }),
  });
const chooseSound = async (key: string) => {
  await user.press(picker());
  await user.press(screen.getByRole("radio", { name: t(`notification.sound.${key}`) }));
};

beforeEach(async () => {
  await act(() => i18n.changeLanguage(AppLocale.EN));
  mockCheck.mockReset();
  phoneSays(PermissionStatus.UNDETERMINED);
  mockRequest.mockReset().mockResolvedValue({ status: PermissionStatus.DENIED });
  soundPreviewManager.forceReset();
  mockPlay.mockClear();
  mockStop.mockClear();
  reschedule.mockClear();
  appStateListeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    appStateListeners.push(listener as (state: AppStateStatus) => void);
    return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
  });
  AppState.currentState = APP_STATE.ACTIVE;
  useCustomSoundsStore.setState({ customSounds: [] });
  useNotificationStore.setState({
    ...useNotificationStore.getInitialState(),
    requestReschedule: reschedule,
  });
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: null,
    tomorrowTimings: null,
  });
});

const PLATFORM = Platform.OS;
afterEach(() => {
  Platform.OS = PLATFORM;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("the first view", () => {
  it("says what happens, where it changes later, and offers to turn alerts on", async () => {
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    expect(
      screen.getByRole("header", { name: t("onboarding.notifications.question") })
    ).toBeOnTheScreen();
    expect(screen.getByText(t("onboarding.alerts.body"))).toBeOnTheScreen();
    expect(screen.getByText(t("onboarding.alerts.whereLater"))).toBeOnTheScreen();
    expect(lastPrimary(props.setPrimary)?.label).toBe(t("onboarding.alerts.turnOn"));
    expect(screen.queryByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeNull();
    expect(mockRequest).not.toHaveBeenCalled();
    expect(controlProblems()).toEqual([]);
  });

  it("shows the next prayer as one item once times are stored", async () => {
    jest.useFakeTimers({ now: new Date(riyadhAt("10:00")) });
    usePrayerTimesStore.setState({ todayTimings: RIYADH_DAY });
    await renderWithTheme(<AlertsStep {...stepProps()} />);

    expect(screen.getByLabelText(new RegExp(t("prayerTimes.dhuhr")))).toBeOnTheScreen();
  });

  it.each([
    [PlatformType.IOS, true],
    [PlatformType.ANDROID, false],
  ])("has the Focus line on %s: %s", async (os, shown) => {
    const before = Platform.OS;
    Platform.OS = os;
    await renderWithTheme(<AlertsStep {...stepProps()} />);

    expect(screen.queryByText(t("onboarding.notifications.focusNote")) !== null).toBe(shown);
    Platform.OS = before;
  });
});

describe("the athan sound", () => {
  it("writes the choice for every prayer, and books it", async () => {
    await renderWithTheme(<AlertsStep {...stepProps()} />);

    await chooseSound(SOUND.MEDINA);

    expect(useNotificationStore.getState().settings.defaults.prayer.sound).toBe(SOUND.MEDINA);
    expect(reschedule).toHaveBeenCalledTimes(1);
  });

  it.each([
    [SOUND.TAKBIR, "onboarding.alerts.bodyShort"],
    [SILENT_SOUND, "onboarding.alerts.bodySilent"],
    [SOUND.YASSER, "onboarding.alerts.body"],
  ])("fits the line to %s", async (sound, line) => {
    await renderWithTheme(<AlertsStep {...stepProps()} />);

    await chooseSound(sound);

    expect(screen.getByText(t(line))).toBeOnTheScreen();
  });

  // Only an athan is marked time-sensitive, so only it comes through a Focus.
  it.each([
    [DEFAULT_ATHAN_SOUND, true],
    [SOUND.TAKBIR, false],
    [SILENT_SOUND, false],
  ])("has the Focus line on iOS for %s: %s", async (sound, shown) => {
    Platform.OS = PlatformType.IOS;
    await renderWithTheme(<AlertsStep {...stepProps()} />);

    if (sound !== DEFAULT_ATHAN_SOUND) await chooseSound(sound);

    expect(screen.queryByText(t("onboarding.notifications.focusNote")) !== null).toBe(shown);
  });

  it("holds the sound and its preview while the phone asks", async () => {
    mockRequest.mockReturnValue(never<Awaited<ReturnType<typeof requestNotificationPermission>>>());
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    expect(picker()).toBeDisabled();
    expect(hear()).toBeDisabled();
  });

  it("names the athan only when an athan is chosen", async () => {
    await renderWithTheme(<AlertsStep {...stepProps()} />);
    const previewName = (sound: string) =>
      t("a11y.prayerDetail.soundPicker.preview", { name: t(`notification.sound.${sound}`) });
    expect(hear()).toBeOnTheScreen();
    // One control plays the athan, not two.
    expect(screen.queryByRole("button", { name: previewName(DEFAULT_ATHAN_SOUND) })).toBeNull();

    await chooseSound(SOUND.TAKBIR);
    expect(hear()).toBeNull();
    expect(screen.getByRole("button", { name: previewName(SOUND.TAKBIR) })).toBeOnTheScreen();

    await chooseSound(SILENT_SOUND);
    expect(hear()).toBeNull();
    expect(screen.queryByRole("button", { name: previewName(SILENT_SOUND) })).toBeNull();
  });
});

describe("a sound the step cannot name", () => {
  const preview = (name: string) => t("a11y.prayerDetail.soundPicker.preview", { name });

  it("offers no sound choice when a prayer has its own, and keeps it", async () => {
    const overrides = { [PRAYER_ID.FAJR]: { prayer: { sound: SOUND.TAKBIR } } };
    useNotificationStore.setState({
      settings: { ...useNotificationStore.getState().settings, overrides },
    });
    const props = stepProps();
    Platform.OS = PlatformType.IOS;
    await renderWithTheme(<AlertsStep {...props} />);

    // Other prayers may still play the athan, so no one sound is named.
    expect(screen.getByText(t("onboarding.alerts.bodyOwn"))).toBeOnTheScreen();
    expect(screen.queryByText(t("onboarding.notifications.focusNote"))).toBeNull();
    expect(hear()).toBeNull();
    expect(screen.queryByText(t("onboarding.alerts.sound"))).toBeNull();
    expect(lastPrimary(props.setPrimary)?.label).toBe(t("onboarding.alerts.turnOn"));
    expect(useNotificationStore.getState().settings.overrides).toEqual(overrides);
  });

  it("does not call a file the person added the athan", async () => {
    const id = "custom_mine";
    const settings = useNotificationStore.getState().settings;
    useNotificationStore.setState({
      settings: {
        ...settings,
        defaults: { ...settings.defaults, prayer: { ...settings.defaults.prayer, sound: id } },
      },
    });
    useCustomSoundsStore.setState({
      customSounds: [
        {
          id,
          name: "My file",
          contentUri: "content://mine",
          availableFor: [NOTIFICATION_TYPE.PRAYER],
          fileName: "mine.mp3",
          fileSize: 1,
          fileIdentifier: "mine",
          dateAdded: "2026-01-01",
        } as CustomSound,
      ],
    });
    await renderWithTheme(<AlertsStep {...stepProps()} />);

    expect(screen.getByText(t("onboarding.alerts.bodyShort"))).toBeOnTheScreen();
    expect(hear()).toBeNull();
    expect(screen.getByRole("button", { name: preview("My file") })).toBeOnTheScreen();
  });
});

describe("the preview", () => {
  const playing = async () => {
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);
    await press(t("onboarding.notifications.hearAthan"));
    expect(stop()).toBeOnTheScreen();
    return props;
  };

  it("stops when the step is left", async () => {
    await playing();

    await screen.unmount();

    await waitFor(() => expect(mockStop).toHaveBeenCalled());
  });

  it("stops while an ended walk fades out", async () => {
    const props = stepProps();
    const view = await renderWithTheme(<AlertsStep {...props} />);
    expect(mockStop).not.toHaveBeenCalled();

    await view.rerender(<AlertsStep {...props} leaving />);

    expect(mockStop).toHaveBeenCalled();
  });

  it("stops before the phone's question opens", async () => {
    const order: string[] = [];
    mockStop.mockImplementationOnce(() => {
      order.push("stop");
      return Promise.resolve();
    });
    mockRequest.mockImplementation(async () => {
      order.push("ask");
      return { status: PermissionStatus.DENIED };
    });
    const props = await playing();

    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    expect(order).toEqual(["stop", "ask"]);
    expect(hear()).toBeOnTheScreen();
  });

  it("stops when the app goes to the background", async () => {
    await playing();

    await changeAppState(APP_STATE.BACKGROUND);

    await waitFor(() => expect(mockStop).toHaveBeenCalled());
    expect(hear()).toBeOnTheScreen();
  });
});

describe("the phone's answer", () => {
  it("moves on once allowed", async () => {
    mockRequest.mockResolvedValue({ status: PermissionStatus.GRANTED });
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    expect(props.onNext).toHaveBeenCalledTimes(1);
    expect(jest.mocked(props.setBusy).mock.calls).toEqual([[true], [false]]);
  });

  it("asks for the alerts to be booked before it moves on", async () => {
    mockRequest.mockResolvedValue({ status: PermissionStatus.GRANTED });
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    expect(reschedule).toHaveBeenCalledTimes(1);
    expect(reschedule.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(props.onNext).mock.invocationCallOrder[0]
    );
  });

  it("knows a refusal for good from one read of the phone", async () => {
    phoneSays(PermissionStatus.DENIED, false);
    mockAnswer.mockRejectedValue(new Error("second read failed"));
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    expect(await screen.findByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeOnTheScreen();
    expect(lastPrimary(props.setPrimary)).toBeNull();
  });

  it("leaves the frame's Continue when alerts are already allowed", async () => {
    phoneSays(PermissionStatus.GRANTED);
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    await waitFor(() => expect(lastPrimary(props.setPrimary)).toBeNull());
    expect(screen.queryByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeNull();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it("says what to do after a no, with the sound still choosable", async () => {
    refusesForGood();
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    expect(screen.getByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toHaveTextContent(
      t("onboarding.notifications.deniedBody")
    );
    expect(lastPrimary(props.setPrimary)).toBeNull();
    expect(props.onNext).not.toHaveBeenCalled();
    expect(hear()).toBeOnTheScreen();
  });

  it("opens on the denied view when the phone refused before", async () => {
    phoneSays(PermissionStatus.DENIED);
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    expect(await screen.findByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeOnTheScreen();
    expect(lastPrimary(props.setPrimary)).toBeNull();
  });

  it("opens the phone's settings from a refusal, and offers it at no other time", async () => {
    const open = jest.mocked(openPhoneNotificationSettings);
    open.mockClear();
    refusesForGood();
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);
    const name = t("notification.permission.openSettings");
    expect(screen.queryByRole("button", { name })).toBeNull();

    await act(async () => lastPrimary(props.setPrimary)?.onPress());
    await screen.findByRole("button", { name });
    await press(name);

    expect(open).toHaveBeenCalledTimes(1);
    expect(controlProblems()).toEqual([]);
    // The frame's Continue stays the way on.
    expect(lastPrimary(props.setPrimary)).toBeNull();
  });

  it("reads the answer again on return from the phone's settings", async () => {
    phoneSays(PermissionStatus.DENIED);
    await renderWithTheme(<AlertsStep {...stepProps()} />);
    await screen.findByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED);

    phoneSays(PermissionStatus.GRANTED);
    await changeAppState(APP_STATE.BACKGROUND);
    await changeAppState(APP_STATE.ACTIVE);

    await waitFor(() =>
      expect(screen.queryByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeNull()
    );
  });

  it("still offers to ask where Android calls an unasked phone denied", async () => {
    phoneSays(PermissionStatus.DENIED, true);
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    expect(lastPrimary(props.setPrimary)?.label).toBe(t("onboarding.alerts.turnOn"));
    expect(screen.queryByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeNull();
  });

  it("offers to ask again after one no the phone will let it repeat", async () => {
    phoneSays(PermissionStatus.UNDETERMINED);
    mockRequest.mockImplementation(async () => {
      phoneSays(PermissionStatus.DENIED, true);
      return { status: PermissionStatus.DENIED };
    });
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);
    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    expect(screen.queryByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeNull();
    expect(lastPrimary(props.setPrimary)?.label).toBe(t("onboarding.alerts.turnOn"));

    await changeAppState(APP_STATE.BACKGROUND);
    await changeAppState(APP_STATE.ACTIVE);

    expect(screen.queryByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeNull();
    expect(lastPrimary(props.setPrimary)?.label).toBe(t("onboarding.alerts.turnOn"));
  });

  it("keeps a refusal for good when the phone's question hands the app back", async () => {
    refusesForGood();
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);
    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    await changeAppState(APP_STATE.BACKGROUND);
    await changeAppState(APP_STATE.ACTIVE);

    expect(screen.getByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED)).toBeOnTheScreen();
    expect(lastPrimary(props.setPrimary)).toBeNull();
  });

  const BODY_KEYS = ["body", "bodyOwn", "bodyShort", "bodySilent"];
  const promises = () => ({
    body: BODY_KEYS.filter((key) => screen.queryByText(t(`onboarding.alerts.${key}`)) !== null),
    focus: screen.queryByText(t("onboarding.notifications.focusNote")) !== null,
  });

  it.each([
    ["not asked", PermissionStatus.UNDETERMINED, true],
    ["free to ask again", PermissionStatus.DENIED, true],
    ["allowed", PermissionStatus.GRANTED, true],
    ["refused for good", PermissionStatus.DENIED, false],
  ])("says what will play while %s", async (_, status, canAskAgain) => {
    Platform.OS = PlatformType.IOS;
    phoneSays(status, canAskAgain);
    await renderWithTheme(<AlertsStep {...stepProps()} />);
    await act(async () => {});

    expect(promises()).toEqual({ body: canAskAgain ? ["body"] : [], focus: canAskAgain });
    expect(
      screen.getByRole("header", { name: t("onboarding.notifications.question") })
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED) !== null).toBe(!canAskAgain);
  });

  it.each([
    ["a prayer's own sound", { [PRAYER_ID.FAJR]: { prayer: { sound: SOUND.TAKBIR } } }, undefined],
    ["a short sound", {}, SOUND.TAKBIR],
    ["no sound", {}, SILENT_SOUND],
  ])("promises nothing with %s once refused for good", async (_, overrides, sound) => {
    const { settings } = useNotificationStore.getState();
    const prayer = {
      ...settings.defaults.prayer,
      ...(sound ? { sound: sound as typeof settings.defaults.prayer.sound } : {}),
    };
    useNotificationStore.setState({
      settings: { ...settings, overrides, defaults: { ...settings.defaults, prayer } },
    });
    Platform.OS = PlatformType.IOS;
    phoneSays(PermissionStatus.DENIED);
    await renderWithTheme(<AlertsStep {...stepProps()} />);
    await screen.findByTestId(ONBOARDING_PART.NOTIFICATIONS_DENIED);

    expect(promises()).toEqual({ body: [], focus: false });
    expect(
      screen.getByRole("button", { name: t("notification.permission.openSettings") })
    ).toBeOnTheScreen();
  });

  it("speaks a new no once on iOS", async () => {
    const before = Platform.OS;
    Platform.OS = PlatformType.IOS;
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
    refusesForGood();
    const props = stepProps();
    await renderWithTheme(<AlertsStep {...props} />);

    await act(async () => lastPrimary(props.setPrimary)?.onPress());

    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      t("onboarding.notifications.deniedBody")
    );
    Platform.OS = before;
  });
});

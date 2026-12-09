import { act, renderHook } from "@testing-library/react-native";

import { usePrayerAlertSettings } from "@/hooks/usePrayerAlertSettings";
import { useNotificationStore } from "@/stores/notification";
import { NOTIFICATION_FIELD, NOTIFICATION_TYPE } from "@/constants/Notification";
import { PRAYER_ID, type PrayerId } from "@/constants/Prayer";
import type { IqamaSoundKey, PrayerSoundKey } from "@/constants/sounds";
import { scheduleAllNotifications } from "@/utils/notificationScheduler";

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

const SOUND: PrayerSoundKey = "athan2";
const IQAMA_SOUND: IqamaSoundKey = "beep";

const store = () => useNotificationStore.getState();
// The store's starting settings, including the seeded Maghrib iqama override.
const INITIAL_SETTINGS = store().settings;

const renderFor = (prayerId: PrayerId) => renderHook(() => usePrayerAlertSettings(prayerId));

beforeEach(() => {
  useNotificationStore.setState({
    settings: { ...INITIAL_SETTINGS, overrides: {} },
    pendingReschedule: false,
    batchDepth: 0,
  });
});

describe("usePrayerAlertSettings", () => {
  it("returns the defaults for a prayer with no override", async () => {
    const { result } = await renderFor(PRAYER_ID.FAJR);

    expect(result.current.configs).toEqual({
      [NOTIFICATION_TYPE.PRAYER]: INITIAL_SETTINGS.defaults.prayer,
      [NOTIFICATION_TYPE.IQAMA]: INITIAL_SETTINGS.defaults.iqama,
      [NOTIFICATION_TYPE.PRE_ATHAN]: INITIAL_SETTINGS.defaults.preAthan,
    });
    expect(result.current.isCustom).toBe(false);
  });

  it("shows a write on the next render", async () => {
    const { result } = await renderFor(PRAYER_ID.FAJR);

    await act(() => result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.TIMING, 20));

    expect(result.current.configs[NOTIFICATION_TYPE.IQAMA].timing).toBe(20);
  });

  it("shows an override written elsewhere", async () => {
    const { result } = await renderFor(PRAYER_ID.FAJR);

    await act(() =>
      store().replaceOverride(PRAYER_ID.FAJR, NOTIFICATION_TYPE.PRAYER, { sound: SOUND })
    );

    expect(result.current.configs[NOTIFICATION_TYPE.PRAYER].sound).toBe(SOUND);
  });

  it("keeps a sibling field when another field is written", async () => {
    const { result } = await renderFor(PRAYER_ID.FAJR);

    await act(() =>
      result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.ENABLED, true)
    );
    await act(() =>
      result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.SOUND, IQAMA_SOUND)
    );
    await act(() => result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.TIMING, 20));

    expect(result.current.configs[NOTIFICATION_TYPE.IQAMA]).toEqual({
      ...INITIAL_SETTINGS.defaults.iqama,
      enabled: true,
      sound: IQAMA_SOUND,
      timing: 20,
    });
  });

  it("writes only its own prayer", async () => {
    const { result } = await renderFor(PRAYER_ID.FAJR);

    await act(() =>
      result.current.update(NOTIFICATION_TYPE.PRAYER, NOTIFICATION_FIELD.SOUND, SOUND)
    );

    expect(Object.keys(store().settings.overrides)).toEqual([PRAYER_ID.FAJR]);
  });

  it("never writes the defaults", async () => {
    const { result } = await renderFor(PRAYER_ID.FAJR);
    const { defaults } = store().settings;

    await act(() =>
      result.current.update(NOTIFICATION_TYPE.PRAYER, NOTIFICATION_FIELD.SOUND, SOUND)
    );
    await act(() => result.current.reset());

    expect(store().settings.defaults).toBe(defaults);
  });

  describe("custom tag", () => {
    it("marks a prayer custom once a field differs from the default", async () => {
      const { result } = await renderFor(PRAYER_ID.FAJR);

      await act(() =>
        result.current.update(NOTIFICATION_TYPE.PRE_ATHAN, NOTIFICATION_FIELD.ENABLED, true)
      );

      expect(result.current.isCustom).toBe(true);
    });

    it("clears the mark when the field returns to the default", async () => {
      const { enabled } = INITIAL_SETTINGS.defaults.preAthan;
      const { result } = await renderFor(PRAYER_ID.FAJR);

      await act(() =>
        result.current.update(NOTIFICATION_TYPE.PRE_ATHAN, NOTIFICATION_FIELD.ENABLED, !enabled)
      );
      await act(() =>
        result.current.update(NOTIFICATION_TYPE.PRE_ATHAN, NOTIFICATION_FIELD.ENABLED, enabled)
      );

      expect(result.current.isCustom).toBe(false);
    });

    it("clears the mark when the default moves to the prayer's value", async () => {
      const { result } = await renderFor(PRAYER_ID.FAJR);
      await act(() =>
        result.current.update(NOTIFICATION_TYPE.PRAYER, NOTIFICATION_FIELD.SOUND, SOUND)
      );

      await act(() =>
        store().updateDefault(NOTIFICATION_TYPE.PRAYER, NOTIFICATION_FIELD.SOUND, SOUND)
      );

      expect(result.current.isCustom).toBe(false);
    });

    it("ignores another prayer's override", async () => {
      await store().updateOverride(
        PRAYER_ID.ASR,
        NOTIFICATION_TYPE.PRAYER,
        NOTIFICATION_FIELD.SOUND,
        SOUND
      );

      const { result } = await renderFor(PRAYER_ID.FAJR);

      expect(result.current.isCustom).toBe(false);
    });

    // Applying to all changes the defaults, so a later 5 is the person's.
    it("marks Maghrib's 5-minute Iqama custom once the defaults have changed", async () => {
      useNotificationStore.setState({
        settings: {
          ...INITIAL_SETTINGS,
          defaults: {
            ...INITIAL_SETTINGS.defaults,
            iqama: { ...INITIAL_SETTINGS.defaults.iqama, timing: 15 },
          },
          overrides: { [PRAYER_ID.MAGHRIB]: { [NOTIFICATION_TYPE.IQAMA]: { timing: 5 } } },
        },
      });

      const { result } = await renderFor(PRAYER_ID.MAGHRIB);

      expect(result.current.isCustom).toBe(true);
    });
  });

  describe("reset", () => {
    it("removes every type of this prayer's override", async () => {
      const { result } = await renderFor(PRAYER_ID.FAJR);
      await act(() =>
        result.current.update(NOTIFICATION_TYPE.PRAYER, NOTIFICATION_FIELD.SOUND, SOUND)
      );
      await act(() =>
        result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.TIMING, 20)
      );

      await act(() => result.current.reset());

      expect(store().settings.overrides[PRAYER_ID.FAJR]).toBeUndefined();
      expect(result.current.isCustom).toBe(false);
      expect(result.current.configs[NOTIFICATION_TYPE.PRAYER]).toEqual(
        INITIAL_SETTINGS.defaults.prayer
      );
    });

    it("puts Maghrib back on its fresh-install 5 minutes", async () => {
      useNotificationStore.setState({ settings: INITIAL_SETTINGS });
      const { result } = await renderFor(PRAYER_ID.MAGHRIB);
      await act(() =>
        result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.TIMING, 20)
      );

      await act(() => result.current.reset());

      expect(store().settings.overrides[PRAYER_ID.MAGHRIB]).toEqual(
        INITIAL_SETTINGS.overrides[PRAYER_ID.MAGHRIB]
      );
      expect(result.current.isCustom).toBe(false);
    });

    // The prayer sheet holds an edit session open, so the booking waits for its close.
    it("reports success inside an open session and books on its close", async () => {
      const { result } = await renderFor(PRAYER_ID.FAJR);
      await act(() =>
        result.current.update(NOTIFICATION_TYPE.PRAYER, NOTIFICATION_FIELD.SOUND, SOUND)
      );
      const scheduler = scheduleAllNotifications as jest.Mock;
      scheduler.mockClear();
      let close = () => {};
      const session = store().withBatch(() => new Promise<void>((resolve) => (close = resolve)));

      await act(async () => expect(await result.current.reset()).toBe(true));
      expect(scheduler).not.toHaveBeenCalled();

      close();
      await act(() => session);
      expect(scheduler).toHaveBeenCalledTimes(1);
      expect(store().pendingReschedule).toBe(false);
    });

    it("leaves another prayer's override in place", async () => {
      await store().updateOverride(
        PRAYER_ID.ASR,
        NOTIFICATION_TYPE.IQAMA,
        NOTIFICATION_FIELD.TIMING,
        25
      );
      const { result } = await renderFor(PRAYER_ID.FAJR);
      await act(() =>
        result.current.update(NOTIFICATION_TYPE.PRAYER, NOTIFICATION_FIELD.SOUND, SOUND)
      );

      await act(() => result.current.reset());

      expect(store().settings.overrides[PRAYER_ID.ASR]).toEqual({
        [NOTIFICATION_TYPE.IQAMA]: { timing: 25 },
      });
    });
  });

  describe("applying one prayer's alerts to all", () => {
    it("counts no prayer as custom on a fresh install", async () => {
      useNotificationStore.setState({ settings: INITIAL_SETTINGS });

      const { result } = await renderFor(PRAYER_ID.FAJR);
      const maghrib = await renderFor(PRAYER_ID.MAGHRIB);

      expect(result.current.othersCustom).toBe(0);
      expect(result.current.isCustom).toBe(false);
      expect(maghrib.result.current.isCustom).toBe(false);
    });

    it("counts Maghrib once the person changes its Iqama, and not once it is back at 5", async () => {
      useNotificationStore.setState({ settings: INITIAL_SETTINGS });
      const { result } = await renderFor(PRAYER_ID.FAJR);
      const maghrib = await renderFor(PRAYER_ID.MAGHRIB);

      await act(() =>
        maghrib.result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.TIMING, 15)
      );
      expect(maghrib.result.current.isCustom).toBe(true);
      expect(result.current.othersCustom).toBe(1);

      await act(() =>
        maghrib.result.current.update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.TIMING, 5)
      );
      expect(maghrib.result.current.isCustom).toBe(false);
      expect(result.current.othersCustom).toBe(0);
    });

    it("keeps Maghrib custom when its Iqama is set to the default's 10 and then turned off", async () => {
      useNotificationStore.setState({ settings: INITIAL_SETTINGS });
      const maghrib = await renderFor(PRAYER_ID.MAGHRIB);
      const { update } = maghrib.result.current;

      await act(() => update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.ENABLED, true));
      await act(() => update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.TIMING, 10));
      await act(() => update(NOTIFICATION_TYPE.IQAMA, NOTIFICATION_FIELD.ENABLED, false));

      expect(maghrib.result.current.configs[NOTIFICATION_TYPE.IQAMA].timing).toBe(10);
      expect(maghrib.result.current.isCustom).toBe(true);

      await act(() => maghrib.result.current.reset());
      expect(maghrib.result.current.configs[NOTIFICATION_TYPE.IQAMA].timing).toBe(5);
      expect(maghrib.result.current.isCustom).toBe(false);
    });

    it("replaces Maghrib's seeded Iqama when Fajr's alerts are applied to all", async () => {
      useNotificationStore.setState({ settings: INITIAL_SETTINGS });
      const { result } = await renderFor(PRAYER_ID.FAJR);

      await act(() => result.current.applyToAll());

      const maghrib = await renderFor(PRAYER_ID.MAGHRIB);
      expect(store().settings.overrides).toEqual({});
      expect(maghrib.result.current.configs[NOTIFICATION_TYPE.IQAMA].timing).toBe(
        INITIAL_SETTINGS.defaults.iqama.timing
      );
      expect(maghrib.result.current.isCustom).toBe(false);
    });

    it("makes this prayer's alerts the defaults, clears every override, and reschedules once", async () => {
      useNotificationStore.setState({
        settings: {
          ...INITIAL_SETTINGS,
          overrides: {
            [PRAYER_ID.ASR]: { [NOTIFICATION_TYPE.PRAYER]: { sound: SOUND } },
            [PRAYER_ID.MAGHRIB]: { [NOTIFICATION_TYPE.IQAMA]: { timing: 5 } },
            [PRAYER_ID.ISHA]: { [NOTIFICATION_TYPE.PRAYER]: { enabled: false } },
          },
        },
      });
      const { scheduleAllNotifications } = jest.requireMock("@/utils/notificationScheduler");
      scheduleAllNotifications.mockClear();
      const { result } = await renderFor(PRAYER_ID.ASR);

      await act(() => result.current.applyToAll());

      const { defaults, overrides } = store().settings;
      expect(overrides).toEqual({});
      expect(defaults.prayer).toEqual({ ...INITIAL_SETTINGS.defaults.prayer, sound: SOUND });
      expect(defaults.iqama).toEqual(INITIAL_SETTINGS.defaults.iqama);
      expect(defaults.qada).toEqual(INITIAL_SETTINGS.defaults.qada);
      expect(scheduleAllNotifications).toHaveBeenCalledTimes(1);
    });
  });
});

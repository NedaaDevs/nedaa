import { NOTIFICATION_TYPE, PRAYER_NOTIFICATION_TYPES } from "@/constants/Notification";
import { PRAYER_IDS, type PrayerId } from "@/constants/Prayer";
import { isBookingSettled, seededOverride, useNotificationStore } from "@/stores/notification";
import {
  getEffectiveConfig,
  type ConfigForType,
  type NotificationDefaults,
  type NotificationSettings,
  type PrayerNotificationType,
} from "@/types/notification";

export type PrayerAlertConfigs = { [T in PrayerNotificationType]: ConfigForType<T> };

export type PrayerAlertSettings = {
  /** Each type's defaults with this prayer's override on top. */
  configs: PrayerAlertConfigs;
  /** Whether the person set any of this prayer's alerts themselves. */
  isCustom: boolean;
  /** Sets one field for this prayer; the default value clears it instead. */
  update: <T extends PrayerNotificationType, K extends keyof ConfigForType<T>>(
    type: T,
    field: K,
    value: ConfigForType<T>[K]
  ) => Promise<void>;
  /** Back to a fresh install's values; false if the alerts were not booked. */
  reset: () => Promise<boolean>;
  /** How many other prayers are custom; applying to all clears them. */
  othersCustom: number;
  /** Gives every prayer these alerts; false if the alerts were not booked. */
  applyToAll: () => Promise<boolean>;
};

// A stored field counts when it differs from what Reset gives: the default,
// or the fresh-install seed where there is one.
export const isPrayerCustom = (
  prayerId: PrayerId,
  defaults: NotificationDefaults,
  overrides: NotificationSettings["overrides"]
) =>
  PRAYER_NOTIFICATION_TYPES.some((type) => {
    const stored: Record<string, unknown> = overrides[prayerId]?.[type] ?? {};
    const baseline: Record<string, unknown> = {
      ...defaults[type],
      ...seededOverride(prayerId, type, defaults),
    };
    return Object.entries(stored).some(([field, value]) => value !== baseline[field]);
  });

// Each write reschedules unless a useNotificationEditSession is open.
export const usePrayerAlertSettings = (prayerId: PrayerId): PrayerAlertSettings => {
  const defaults = useNotificationStore((state) => state.settings.defaults);
  const overrides = useNotificationStore((state) => state.settings.overrides);
  const updateOverride = useNotificationStore((state) => state.updateOverride);
  const replaceOverride = useNotificationStore((state) => state.replaceOverride);
  const withBatch = useNotificationStore((state) => state.withBatch);
  const applyToAllPrayers = useNotificationStore((state) => state.applyToAllPrayers);

  const configs = {
    [NOTIFICATION_TYPE.PRAYER]: getEffectiveConfig(
      prayerId,
      NOTIFICATION_TYPE.PRAYER,
      defaults,
      overrides
    ),
    [NOTIFICATION_TYPE.IQAMA]: getEffectiveConfig(
      prayerId,
      NOTIFICATION_TYPE.IQAMA,
      defaults,
      overrides
    ),
    [NOTIFICATION_TYPE.PRE_ATHAN]: getEffectiveConfig(
      prayerId,
      NOTIFICATION_TYPE.PRE_ATHAN,
      defaults,
      overrides
    ),
  } satisfies PrayerAlertConfigs;

  const isCustom = isPrayerCustom(prayerId, defaults, overrides);
  const othersCustom = PRAYER_IDS.filter(
    (id) => id !== prayerId && isPrayerCustom(id, defaults, overrides)
  ).length;

  return {
    configs,
    isCustom,
    othersCustom,
    applyToAll: () => applyToAllPrayers(prayerId),
    update: (type, field, value) => updateOverride(prayerId, type, field, value),
    // One batch, so a reset costs one reschedule however many types it clears.
    // An empty seed drops the override; Maghrib's seed puts its 5 back.
    reset: async () => {
      await withBatch(async () => {
        for (const type of PRAYER_NOTIFICATION_TYPES) {
          await replaceOverride(prayerId, type, seededOverride(prayerId, type, defaults));
        }
      });
      return isBookingSettled();
    },
  };
};

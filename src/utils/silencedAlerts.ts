import type { NotificationState, OtherTimingNotifications } from "@/types/notification";

type SwitchedAlerts = Pick<
  NotificationState,
  "settings" | "otherTimingNotifications" | "morningNotification" | "eveningNotification"
>;

/**
 * The notification store's alerts with every one the in-app switch silenced turned off at its own
 * switch. Sounds, times and playback stay; `settings.enabled` is left for `finishAlertsSwitchRemoval`,
 * which turns it true once the other stores follow.
 */
export const turnOffSilencedAlerts = <S extends SwitchedAlerts>(state: S): S => {
  const { defaults, overrides } = state.settings;
  // An emptied type or prayer leaves no entry, as the store's writers do.
  const overridesWithoutEnabled = Object.fromEntries(
    Object.entries(overrides).flatMap(([prayerId, types]) => {
      const kept = Object.entries(types).flatMap(([type, config]) => {
        const { enabled: _dropped, ...rest } = config ?? {};
        return Object.keys(rest).length > 0 ? [[type, rest]] : [];
      });
      return kept.length > 0 ? [[prayerId, Object.fromEntries(kept)]] : [];
    })
  );
  const otherTimingNotifications = Object.fromEntries(
    Object.keys(state.otherTimingNotifications).map((id) => [id, false])
  ) as OtherTimingNotifications;

  return {
    ...state,
    settings: {
      ...state.settings,
      defaults: {
        ...defaults,
        prayer: { ...defaults.prayer, enabled: false },
        iqama: { ...defaults.iqama, enabled: false },
        preAthan: { ...defaults.preAthan, enabled: false },
        qada: { ...defaults.qada, enabled: false },
      },
      overrides: overridesWithoutEnabled,
    },
    otherTimingNotifications,
    morningNotification: { ...state.morningNotification, enabled: false },
    eveningNotification: { ...state.eveningNotification, enabled: false },
  };
};

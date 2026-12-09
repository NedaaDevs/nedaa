export enum LocalPermissionStatus {
  GRANTED = "granted",
  DENIED = "denied",
  UNDETERMINED = "undetermined",
}

// Expected conditions under which a scheduling run is a no-op rather than a failure.
export const SchedulingSkipReason = {
  PERMISSION_NOT_GRANTED: "permissionNotGranted",
  NO_PRAYER_TIMES: "noPrayerTimes",
  ALERTS_SWITCH_PENDING: "alertsSwitchPending",
  SCREENSHOT_MODE: "screenshotMode",
} as const;

export type SchedulingSkipReasonValue =
  (typeof SchedulingSkipReason)[keyof typeof SchedulingSkipReason];

// Where a full Athan or Iqama plays; ringer obeys the silent switch, media not.
export const AUDIO_STREAM = { MEDIA: "media", RINGER: "ringer" } as const;

export type AudioStream = (typeof AUDIO_STREAM)[keyof typeof AUDIO_STREAM];

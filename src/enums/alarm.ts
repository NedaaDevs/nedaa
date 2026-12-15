export enum ScheduledAlarmType {
  FAJR = "fajr",
  JUMMAH = "jummah",
  CUSTOM = "custom",
}

// Whose challenge is open, for an alarm being completed: its own or none
// (THIS), another alarm's (OTHER), or not known because the read failed.
export const CHALLENGE_OWNER = {
  THIS: "this",
  OTHER: "other",
  UNKNOWN: "unknown",
} as const;
export type ChallengeOwner = (typeof CHALLENGE_OWNER)[keyof typeof CHALLENGE_OWNER];

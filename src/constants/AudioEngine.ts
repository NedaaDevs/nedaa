/** The services that take turns on the app's one audio player. */
export const AUDIO_OWNER = {
  ATHKAR: "athkar",
  QURAN: "quran",
  PREVIEW: "preview",
  DEBUG: "debug",
} as const;
export type AudioOwner = (typeof AUDIO_OWNER)[keyof typeof AUDIO_OWNER];

/** What the player is doing. */
export const AUDIO_STATE = {
  PLAYING: "playing",
  PAUSED: "paused",
  BUFFERING: "buffering",
  STOPPED: "stopped",
} as const;
export type AudioState = (typeof AUDIO_STATE)[keyof typeof AUDIO_STATE];

// Why a state or track changed. END on a track change: the track before it
// played out. END with STOPPED: the whole queue did. OUTSIDE: a track change
// the app did not ask for, from the lock screen, a headset or the notification.
export const AUDIO_CAUSE = {
  END: "end",
  ERROR: "error",
  SKIP: "skip",
  REPEAT: "repeat",
  USER: "user",
  OUTSIDE: "outside",
} as const;
export type AudioCause = (typeof AUDIO_CAUSE)[keyof typeof AUDIO_CAUSE];

/** A button on the system's media card that the owner handles itself. */
export const AUDIO_COMMAND = {
  STOP: "stop",
} as const;
export type AudioCommand = (typeof AUDIO_COMMAND)[keyof typeof AUDIO_COMMAND];

/** The library's icon names for the card's buttons. */
export const AUDIO_CARD_ICON = { STOP: "stop" } as const;

/** How the queue repeats: not at all, the whole queue, or the current track. */
export const AUDIO_REPEAT = {
  OFF: "off",
  QUEUE: "queue",
  TRACK: "track",
} as const;
export type AudioRepeat = (typeof AUDIO_REPEAT)[keyof typeof AUDIO_REPEAT];

/** The speed that plays as recorded. */
export const AUDIO_NORMAL_RATE = 1;

// Progress ticks slow on long tracks: 1 s, 2 s past an hour, 5 s past two.
// Durations in seconds.
export const AUDIO_PROGRESS_TICK = {
  LONG_FROM: 3600,
  LONG_TICK: 2,
  LONGEST_FROM: 7200,
  LONGEST_TICK: 5,
  TICK: 1,
  // A track that changes within this many ticks of its end played out.
  END_SLACK_TICKS: 1.5,
} as const;

/** The kinds of device the sound can play through. */
export const AUDIO_OUTPUT_KIND = {
  // The phone or tablet itself: its speaker or earpiece.
  DEVICE: "device",
  HEADPHONES: "headphones",
  BLUETOOTH: "bluetooth",
  AIRPLAY: "airplay",
  CAR: "car",
  // A screen on HDMI or DisplayPort.
  SCREEN: "screen",
  OTHER: "other",
} as const;
export type AudioOutputKind = (typeof AUDIO_OUTPUT_KIND)[keyof typeof AUDIO_OUTPUT_KIND];

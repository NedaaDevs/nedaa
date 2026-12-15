import type { ParseKeys } from "i18next";

import type { PLAYBACK_RATE_OPTIONS } from "@/constants/AthkarAudio";
import type { QURAN_PLAYBACK_RATES } from "@/constants/QuranListen";

/** The states of audio that plays, pauses or loads: nothing has failed. */
export const AUDIO_LIVE_STATE = {
  PLAYING: "playing",
  PAUSED: "paused",
  LOADING: "loading",
} as const;

/** What the shared player shows: a live state, or a failure. */
export const AUDIO_PLAYER_STATE = { ...AUDIO_LIVE_STATE, ERROR: "error" } as const;

/** The module that fills the player's slots. */
export const AUDIO_SOURCE = { QURAN: "quran", ATHKAR: "athkar" } as const;

/** The progress slot: a time seek bar, or how far through a list of items. */
export const AUDIO_PROGRESS = { TIME: "time", ITEMS: "items" } as const;

/** Test ids for the shared player's parts. */
export const AUDIO_PLAYER_PART = {
  BAR: "audio-player-bar",
  /** The card inside the bar's glass; elsewhere the card is the bar. */
  BAR_CARD: "audio-player-bar-card",
  BAR_BODY: "audio-player-bar-body",
  PLAY: "audio-player-play",
  SEEK_FILL: "audio-player-seek-fill",
  SEEK_THUMB: "audio-player-seek-thumb",
  EXTRA: "audio-player-extra",
  OPTIONS: "audio-player-options",
  VOICE: "audio-player-voice",
  REPEAT: "audio-player-repeat",
} as const;

/** The player's fixed measures: points, or space tokens for large controls. */
export const AUDIO_PLAYER_SIZE = {
  BAR_HEIGHT: 64,
  BAR_MARK: 40,
  /** The opaque card's edge, where the bar is not on glass. */
  BAR_EDGE: 1.5,
  BAR_LINE: 3,
  CONTROL: 44,
  CONTROL_LARGE: "$12",
  SHEET_MARK: 72,
  STEP: 56,
  STEP_LARGE: "$16",
  PLAY: 72,
  PLAY_LARGE: "$20",
  /** The play icon inside a large play control. */
  PLAY_ICON_LARGE: 36,
  EXTRA_HEIGHT: 56,
  /** The options control is a square as tall as the settings beside it. */
  OPTIONS: 56,
  /** A timer length choice: a 44 pt target with room for its label. */
  TIMER_CHOICE: 48,
  TRACK: 6,
  HANDLE: 20,
} as const;

/** The size of the player's transport controls. */
export const AUDIO_PLAYER_CONTROL_SIZE = { STANDARD: "standard", LARGE: "large" } as const;
export type AudioPlayerControlSize =
  (typeof AUDIO_PLAYER_CONTROL_SIZE)[keyof typeof AUDIO_PLAYER_CONTROL_SIZE];

/** The settings the sheet shows under its controls. */
export const AUDIO_EXTRA = {
  AFTER_SURAH: "afterSurah",
} as const;
export type AudioExtra = (typeof AUDIO_EXTRA)[keyof typeof AUDIO_EXTRA];

/** The sheet's own pages besides the player: options, speeds and the timer. */
export const AUDIO_SHEET_PAGE = { OPTIONS: "options", SPEED: "speed", TIMER: "timer" } as const;

/** A control a player can leave out: the ones that set a timer or a speed. */
export const AUDIO_CONTROL = { SET_TIMER: "setTimer", SET_SPEED: "setSpeed" } as const;
export type AudioControl = (typeof AUDIO_CONTROL)[keyof typeof AUDIO_CONTROL];

/** The reader plays along with the page: no new timer, no speed at 1x. */
export const AUDIO_HIDES_IN_READER = [AUDIO_CONTROL.SET_TIMER, AUDIO_CONTROL.SET_SPEED] as const;

/**
 * Where a player mounts: the dock over the tabs, or a row of the reader's
 * tray.
 */
export const AUDIO_PLAYER_PLACEMENT = { DOCK: "dock", TRAY: "tray" } as const;
export type AudioPlayerPlacement =
  (typeof AUDIO_PLAYER_PLACEMENT)[keyof typeof AUDIO_PLAYER_PLACEMENT];
export type AudioSheetPage = (typeof AUDIO_SHEET_PAGE)[keyof typeof AUDIO_SHEET_PAGE];

/** A speed the player offers, Athkar's or Quran's. */
export type AudioRate =
  (typeof PLAYBACK_RATE_OPTIONS)[number] | (typeof QURAN_PLAYBACK_RATES)[number];

/** A word for how fast each speed is; a new speed needs one to build. */
export const AUDIO_RATE_WORD: Record<AudioRate, ParseKeys> = {
  0.5: "audioPlayer.speed.rate.0_5",
  0.75: "audioPlayer.speed.rate.0_75",
  1: "audioPlayer.speed.rate.1",
  1.25: "audioPlayer.speed.rate.1_25",
  1.5: "audioPlayer.speed.rate.1_5",
  1.75: "audioPlayer.speed.rate.1_75",
  2: "audioPlayer.speed.rate.2",
};

/** What a timer waits for: a length, the item's end, or a clock time. */
export const TIMER_KIND = { MINUTES: "minutes", ITEM_END: "itemEnd", CLOCK: "clock" } as const;
export type TimerKind = (typeof TIMER_KIND)[keyof typeof TIMER_KIND];

/** The item a timer can wait out: a surah, or the athkar. */
export const TIMER_ITEM = { SURAH: "surah", ATHKAR: "athkar" } as const;
export type TimerItem = (typeof TIMER_ITEM)[keyof typeof TIMER_ITEM];

/** The lengths the timer offers at one tap, in minutes. */
export const TIMER_MINUTES = [15, 30, 45, 60] as const;

/** Another length, in minutes: five-minute steps up to four hours. */
export const TIMER_OTHER = { STEP: 5, MIN: 5, MAX: 240, FIRST: 20 } as const;

/** The sound fades out over the timer's last seconds, a step at a time. */
export const TIMER_FADE = { MS: 8000, STEP_MS: 250 } as const;

/** How far one step of the seek bar moves, for a screen reader. */
export const SEEK_STEP_SECONDS = 15;

/** How long the note naming a stopped audio stays. */
export const SWITCH_NOTE_MS = 4000;

/** Milliseconds in a second and in a minute. */
export const SECOND_MS = 1000;
export const MINUTE_MS = 60_000;

/** The timer page's choices besides its lengths. */
export const TIMER_PICK = {
  OFF: "off",
  OTHER: "other",
  ITEM_END: TIMER_KIND.ITEM_END,
  CLOCK: TIMER_KIND.CLOCK,
} as const;
export type TimerPick =
  (typeof TIMER_PICK)[keyof typeof TIMER_PICK] | (typeof TIMER_MINUTES)[number];

/** Test ids for the timer's parts. */
export const TIMER_PART = {
  CONTROL: "audio-timer-control",
  LINE: "audio-timer-line",
  CHOICE: "audio-timer-choice",
  CLOCK_PICKER: "audio-timer-clock-picker",
} as const;

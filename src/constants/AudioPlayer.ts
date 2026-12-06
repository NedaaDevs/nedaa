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
  BAR_BODY: "audio-player-bar-body",
  PLAY: "audio-player-play",
  SEEK_FILL: "audio-player-seek-fill",
  SEEK_THUMB: "audio-player-seek-thumb",
  EXTRA: "audio-player-extra",
  OPTIONS: "audio-player-options",
  VOICE: "audio-player-voice",
} as const;

/** The player's fixed measures, in points. */
export const AUDIO_PLAYER_SIZE = {
  BAR_HEIGHT: 64,
  BAR_MARK: 40,
  BAR_EDGE: 1.5,
  BAR_LINE: 3,
  CONTROL: 44,
  SHEET_MARK: 72,
  STEP: 56,
  PLAY: 72,
  EXTRA_HEIGHT: 56,
  /** The options control is a square as tall as the settings beside it. */
  OPTIONS: 56,
  TRACK: 6,
  HANDLE: 20,
} as const;

/** The settings the sheet shows under its controls. */
export const AUDIO_EXTRA = {
  AFTER_SURAH: "afterSurah",
  TIMER: "timer",
} as const;
export type AudioExtra = (typeof AUDIO_EXTRA)[keyof typeof AUDIO_EXTRA];

/** The sheet's own pages besides the player: its options, and the speeds. */
export const AUDIO_SHEET_PAGE = { OPTIONS: "options", SPEED: "speed" } as const;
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

/** The timer's choices besides a number of minutes. */
export const TIMER_CHOICE = { OFF: "off", SURAH_END: "end" } as const;
export type TimerChoice = (typeof TIMER_CHOICE)[keyof typeof TIMER_CHOICE];

/** The timer's minute choices. */
export const TIMER_MINUTES = [5, 10, 15, 30, 45, 60, 90, 120] as const;

/** How far one step of the seek bar moves, for a screen reader. */
export const SEEK_STEP_SECONDS = 15;

/** How long the note naming a stopped audio stays. */
export const SWITCH_NOTE_MS = 4000;

/** Milliseconds in a second and in a minute. */
export const SECOND_MS = 1000;
export const MINUTE_MS = 60_000;

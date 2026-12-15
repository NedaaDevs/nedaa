import type { ReactNode } from "react";

import type {
  AUDIO_LIVE_STATE,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
  AudioExtra,
  AudioRate,
  TimerItem,
} from "@/constants/AudioPlayer";

/** A state of audio that plays, pauses or loads: nothing has failed. */
export type AudioLiveState = (typeof AUDIO_LIVE_STATE)[keyof typeof AUDIO_LIVE_STATE];
export type AudioPlayerState = (typeof AUDIO_PLAYER_STATE)[keyof typeof AUDIO_PLAYER_STATE];
export type AudioSource = (typeof AUDIO_SOURCE)[keyof typeof AUDIO_SOURCE];

export type AudioPlayerProgress =
  | {
      kind: typeof AUDIO_PROGRESS.TIME;
      /** Seconds, as of `updatedAt` (epoch ms); it moves on while playing. */
      position: number;
      duration: number;
      updatedAt: number;
      /** How fast the position moves on: seconds of audio per second. */
      rate: number;
      onSeek: (seconds: number) => void;
    }
  | { kind: typeof AUDIO_PROGRESS.ITEMS; fraction: number; caption: string };

export type AudioPlayerOption = {
  key: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
};

/** A sheet control that names a setting, writes its value and opens a list. */
export type AudioPlayerExtra = {
  key: AudioExtra;
  name: string;
  value: string;
  options: AudioPlayerOption[];
};

/** The speeds an audio offers, the one it plays at, and how to change it. */
export type AudioPlayerSpeed = {
  rates: readonly AudioRate[];
  rate: number;
  onSelect: (rate: AudioRate) => void;
};

/** Where the sound plays, and the system's picker where the app can open it. */
export type AudioPlayerOutput = {
  name: string;
  /** The sound plays on another screen, such as a TV; the status names it. */
  elsewhere: boolean;
  onPick?: () => void;
};

/** Whether the audio is kept for later, and how to keep or drop it. */
export type AudioPlayerSave = { saved: boolean; onToggle: () => void };

export type AudioPlayerStep = { label: string; onPress: () => void; disabled?: boolean };

/** The round a Repeat plays, of its rounds; null rounds go on until stopped. */
export type AudioPlayerRepeat = { round: number; rounds: number | null };

/** A host's page in the player sheet, opened from its rows. */
export type AudioHostPage = { title: string; body: ReactNode };
export type AudioSheetHost = { open: (page: AudioHostPage) => void; back: () => void };
/** A host's rows on the sheet's player page, or rows that open its pages. */
export type AudioPlayerSection = ReactNode | ((sheet: AudioSheetHost) => ReactNode);

/** What failed, what to do, and the way to try again. */
export type AudioPlayerError = { title: string; help: string; onRetry: () => void };

type AudioPlayerViewBase = {
  source: AudioSource;
  title: string;
  /** The title as a sentence names it, as "Surah Al-Kahf" for a surah. */
  named: string;
  /** The title is a surah's name, in the Quran font where the app uses one. */
  titleIsSurah: boolean;
  /** Whose voice plays; its first letter marks the bar and the sheet. */
  reciter: string;
  /** The sheet's line under the title. */
  subtitle: string;
  /** The bar's line while nothing else needs saying; it may be empty. */
  line: string;
  /** A silence between items: play waits, and nothing says Preparing. */
  between?: boolean;
  /** A passing note, such as which audio a new one stopped. */
  note?: string;
  progress: AudioPlayerProgress;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  previous?: AudioPlayerStep;
  next?: AudioPlayerStep;
  /** Opens the reader where this audio is; it leaves the audio playing. */
  onOpenInReader?: () => void;
  extras: AudioPlayerExtra[];
  /** The item the timer can wait out; no timer without it. */
  timer?: TimerItem;
  speed?: AudioPlayerSpeed;
  output?: AudioPlayerOutput;
  save?: AudioPlayerSave;
  repeat?: AudioPlayerRepeat;
};

/** Only a failed audio carries its failure, and with it Try again. */
export type AudioPlayerView = AudioPlayerViewBase &
  (
    | { state: AudioLiveState; error?: never }
    | { state: typeof AUDIO_PLAYER_STATE.ERROR; error: AudioPlayerError }
  );

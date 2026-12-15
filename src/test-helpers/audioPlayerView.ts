import { AUDIO_PLAYER_STATE, AUDIO_PROGRESS, AUDIO_SOURCE } from "@/constants/AudioPlayer";
import {
  type AudioPlayerError,
  type AudioLiveState,
  type AudioPlayerView,
} from "@/types/audioPlayer";

/** Every field of a view but its state and its failure. */
export type AudioViewFields = Omit<AudioPlayerView, "state" | "error">;

/** Surah Al-Kahf, 30 of 600 seconds in, with no steps or extras. */
const fields = (): AudioViewFields => ({
  source: AUDIO_SOURCE.QURAN,
  title: "Surah Al-Kahf",
  named: "Surah Al-Kahf",
  titleIsSurah: true,
  reciter: "Abdullah Al-Zahrani",
  subtitle: "Abdullah Al-Zahrani",
  line: "Abdullah Al-Zahrani",
  progress: {
    kind: AUDIO_PROGRESS.TIME,
    position: 30,
    duration: 600,
    updatedAt: 0,
    rate: 1,
    onSeek: jest.fn(),
  },
  onPlay: jest.fn(),
  onPause: jest.fn(),
  onStop: jest.fn(),
  extras: [],
});

/** A view of audio that plays, pauses or loads. */
export const liveView = (
  state: AudioLiveState,
  more: Partial<AudioViewFields> = {}
): AudioPlayerView => ({ ...fields(), ...more, state });

/** A view of audio that failed, with Try again. */
export const failedView = (
  more: Partial<AudioViewFields> = {},
  error: Partial<AudioPlayerError> = {}
): AudioPlayerView => ({
  ...fields(),
  ...more,
  state: AUDIO_PLAYER_STATE.ERROR,
  error: { title: "Could not play this surah", help: "Check.", onRetry: jest.fn(), ...error },
});

/** The test id of a host's own rows in the player sheet. */
export const HOST_SECTION_TEST_ID = "host-section";

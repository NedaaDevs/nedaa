import { AUDIO_PROGRESS_TICK } from "@/constants/AudioEngine";

/** Seconds between the player's progress samples for a track this long. */
export const tickOf = (duration: number): number => {
  if (duration > AUDIO_PROGRESS_TICK.LONGEST_FROM) return AUDIO_PROGRESS_TICK.LONGEST_TICK;
  if (duration > AUDIO_PROGRESS_TICK.LONG_FROM) return AUDIO_PROGRESS_TICK.LONG_TICK;
  return AUDIO_PROGRESS_TICK.TICK;
};

/** Within a tick or so of the track's end, where its last sample lands. */
export const atTrackEnd = (position: number, duration: number): boolean =>
  duration > 0 && duration - position <= tickOf(duration) * AUDIO_PROGRESS_TICK.END_SLACK_TICKS;

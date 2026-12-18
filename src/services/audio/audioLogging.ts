import type { AudioLogOperation } from "@/constants/logEvents/audio";
import { LOG_EVENT } from "@/constants/LogEvents";
import { AppLogger } from "@/utils/appLogger";

export const tryAudioLog = (write: () => void): void => {
  try {
    write();
  } catch {
    // Playback proceeds when logging fails.
  }
};

export const logAudioOperationFailure = (operation: AudioLogOperation, error: unknown): void =>
  tryAudioLog(() => AppLogger.event(LOG_EVENT.AUDIO_OPERATION_FAILED, { operation }, error));

// Resolve the domain inside the guard.
export const createAudioLog = (domain: string) => ({
  d: (tag: string, message: string) => tryAudioLog(() => AppLogger.create(domain).d(tag, message)),
  i: (tag: string, message: string) => tryAudioLog(() => AppLogger.create(domain).i(tag, message)),
  w: (tag: string, message: string) => tryAudioLog(() => AppLogger.create(domain).w(tag, message)),
});

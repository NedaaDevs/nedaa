import { useEffect, useState } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";

import { FOCUS_AWAKE_TAG, FOCUS_IDLE_MS } from "@/constants/AthkarFocus";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("athkar");

type Options = {
  /** The session has a dhikr to count, and Focus is the front screen. */
  ready: boolean;
  /** Recitation is playing; the screen stays awake while it does. */
  playing: boolean;
  /** Changes with each count and move, which count as use. */
  activity: string;
};

/**
 * Keeps the screen awake while a session is ready, until it sits idle with no
 * audio. Returns the handler a touch on the screen calls.
 */
export const useFocusAwake = ({ ready, playing, activity }: Options) => {
  const [touches, setTouches] = useState(0);
  const use = `${activity}:${touches}`;
  // The use the screen went idle at; any later use wakes it.
  const [idleAt, setIdleAt] = useState<string | null>(null);
  const idle = idleAt === use;

  useEffect(() => {
    if (!ready || playing) return;
    const timer = setTimeout(() => setIdleAt(use), FOCUS_IDLE_MS);
    return () => clearTimeout(timer);
  }, [ready, playing, use]);

  const awake = ready && (playing || !idle);
  useEffect(() => {
    if (!awake) return;
    activateKeepAwakeAsync(FOCUS_AWAKE_TAG).catch((error: unknown) =>
      log.w("KeepAwake", `keep awake failed: ${String(error)}`)
    );
    return () => {
      deactivateKeepAwake(FOCUS_AWAKE_TAG).catch((error: unknown) =>
        log.w("KeepAwake", `release failed: ${String(error)}`)
      );
    };
  }, [awake]);

  return () => setTouches((n) => n + 1);
};

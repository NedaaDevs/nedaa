import { useEffect } from "react";

// iOS runs expo-modules async calls on one serial queue. A permission read
// asked while an alarm screen holds waits until the hold ends or its window.
let holds = 0;
// When the hold began; every read of one hold shares its one window.
let heldSince: number | null = null;
let waiting: (() => void)[] = [];

const release = () => {
  holds -= 1;
  if (holds > 0) return;
  // A commit runs cleanups before mounts, so a screen taking the hold over
  // adds it before this check.
  void Promise.resolve().then(() => {
    if (holds > 0) return;
    heldSince = null;
    const ready = waiting;
    waiting = [];
    for (const go of ready) go();
  });
};

/** Holds permission reads while `active`; the effect owns both ends. */
export const useAlarmWorkFirst = (active: boolean): void => {
  useEffect(() => {
    if (!active) return;
    heldSince ??= Date.now();
    holds += 1;
    return release;
  }, [active]);
};

/** Settles with no hold, when the hold ends, or `maxMs` after it began. */
export const afterAlarmWork = (maxMs: number): Promise<void> => {
  if (heldSince === null) return Promise.resolve();
  const left = heldSince + maxMs - Date.now();
  if (left <= 0) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const go = () => {
      clearTimeout(timer);
      waiting = waiting.filter((other) => other !== go);
      resolve();
    };
    const timer = setTimeout(go, left);
    waiting.push(go);
  });
};

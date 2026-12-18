// Records the intervals a suite starts, so the suite's end can stop the ones
// still running: an interval left running fires after jest tears the suite down.

type IntervalTimers = Pick<typeof globalThis, "setInterval" | "clearInterval">;
type IntervalId = ReturnType<typeof setInterval>;

/** Wraps the timers in place; returns the call that clears what is left. */
export const trackIntervals = (timers: IntervalTimers): (() => void) => {
  const live = new Set<IntervalId>();
  const start = timers.setInterval;
  const stop = timers.clearInterval;

  timers.setInterval = ((...args: Parameters<typeof setInterval>) => {
    const id = start(...args);
    live.add(id);
    return id;
  }) as typeof setInterval;
  timers.clearInterval = ((id?: IntervalId) => {
    if (id !== undefined) live.delete(id);
    stop(id);
  }) as typeof clearInterval;

  return () => {
    for (const id of live) stop(id);
    live.clear();
  };
};

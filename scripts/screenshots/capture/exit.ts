type ExitIo = {
  once: (signal: "SIGINT" | "SIGTERM", handler: () => void) => void;
  exit: (code: number) => void;
};

/** Builds restoreOnExit on a process; tests pass a fake one. */
export const createExitCleanup = (io: ExitIo) => {
  const pending = new Set<() => Promise<void>>();
  let listening = false;
  // One handler for every restore, so none exits while another still runs.
  const onSignal = () =>
    void Promise.allSettled([...pending].map((restore) => restore())).finally(() => io.exit(1));

  // Runs `restore` once: when the returned finish is awaited, or on Ctrl-C.
  return (restore: () => Promise<void>): (() => Promise<void>) => {
    const once = async () => {
      if (!pending.delete(once)) return;
      await restore();
    };
    pending.add(once);
    if (!listening) {
      listening = true;
      io.once("SIGINT", onSignal);
      io.once("SIGTERM", onSignal);
    }
    return once;
  };
};

/** Undoes a device change when the run ends, Ctrl-C included. */
export const restoreOnExit = createExitCleanup({
  once: (signal, handler) => void process.once(signal, handler),
  exit: (code) => process.exit(code),
});

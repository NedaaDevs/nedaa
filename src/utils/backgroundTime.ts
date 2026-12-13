import * as ExpoAlarm from "expo-alarm";

import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("db");
const LOG_TAG = "BackgroundTime";

/**
 * What `begin` returns while the running task is ending: a user joining it
 * would get neither time nor the expiry, so no work may start. A module copy
 * older than the constant still refuses with 0, as the Swift does.
 */
export const BACKGROUND_TIME_REFUSED: number =
  typeof ExpoAlarm.BACKGROUND_WORK_REFUSED === "number" ? ExpoAlarm.BACKGROUND_WORK_REFUSED : 0;

/** The work did not start, or stopped, because background time ran out. */
export class BackgroundTimeExpiredError extends Error {
  constructor() {
    super("Background time ran out before the database work could finish");
    this.name = "BackgroundTimeExpiredError";
  }
}

/**
 * Background time around a unit of work; `begin` returns null if none, or
 * `BACKGROUND_TIME_REFUSED`.
 */
export type BackgroundTime = {
  begin: (name: string) => number | null;
  end: (id: number) => void;
  /** Calls `listener` as background time runs out; returns its remover. */
  onExpire: (listener: () => void) => () => void;
};

// One entry per onExpire call, so each remover drops its own registration.
const expiryListeners = new Set<{ listener: () => void }>();
let listeningToNative = false;

// A listener that throws stops no other: each stops its own database's work.
const notifyExpiry = () => {
  [...expiryListeners].forEach(({ listener }) => {
    try {
      listener();
    } catch (error) {
      log.e(LOG_TAG, "expiry listener failed", error as Error);
    }
  });
};

// One native subscription, made on first use, serves every listener.
const listenToNative = () => {
  const event = ExpoAlarm.BACKGROUND_TIME_EXPIRING_EVENT;
  if (listeningToNative || typeof ExpoAlarm.addListener !== "function") return;
  // A module copy older than the event name never sends it.
  if (typeof event !== "string") return;
  ExpoAlarm.addListener(event, notifyExpiry);
  listeningToNative = true;
};

// Each call checks the function exists: bun copies modules/expo-alarm into
// node_modules, and a copy older than these functions must not throw.
export const appBackgroundTime: BackgroundTime = {
  begin: (name) =>
    typeof ExpoAlarm.beginBackgroundWork === "function"
      ? ExpoAlarm.beginBackgroundWork(name)
      : null,
  end: (id) => {
    if (typeof ExpoAlarm.endBackgroundWork === "function") ExpoAlarm.endBackgroundWork(id);
  },
  onExpire: (listener) => {
    listenToNative();
    const entry = { listener };
    expiryListeners.add(entry);
    return () => {
      expiryListeners.delete(entry);
    };
  },
};

/** Keeps background time from before `work` starts until it settles. */
export const withBackgroundTime = async <T>(
  name: string,
  work: () => Promise<T>,
  time: BackgroundTime = appBackgroundTime
): Promise<T> => {
  const id = time.begin(name);
  if (id === BACKGROUND_TIME_REFUSED) throw new BackgroundTimeExpiredError();
  try {
    return await work();
  } finally {
    if (id !== null) time.end(id);
  }
};

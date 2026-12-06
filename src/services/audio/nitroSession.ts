import { Platform, PermissionsAndroid } from "react-native";
import { TrackPlayer } from "react-native-nitro-player";
import type { TrackItem, TrackPlayerState, Reason } from "react-native-nitro-player";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("audio-session");

// Nitro's playback states and state-change reasons, named so comparisons aren't
// bare string literals. Values mirror the library's TrackPlayerState / Reason.
export const NITRO_STATE = {
  PLAYING: "playing",
  PAUSED: "paused",
  STOPPED: "stopped",
  BUFFERING: "buffering",
} as const;

export const NITRO_REASON = {
  USER_ACTION: "user_action",
  SKIP: "skip",
  END: "end",
  ERROR: "error",
  REPEAT: "repeat",
} as const;

export type NitroOwner = "athkar" | "quran" | "debug" | "preview";

export type NitroHandlers = {
  // `reason` distinguishes an auto-advance ("end") from a user skip.
  onChangeTrack?: (track: TrackItem, reason?: Reason) => void;
  // `reason` distinguishes a natural queue-end ("end") from an error/interruption.
  onPlaybackStateChange?: (state: TrackPlayerState, reason?: Reason) => void;
  onProgress?: (position: number, duration: number, seeked: boolean) => void;
  // Called when another owner takes the player; the losing owner must tear down.
  // Return a promise so acquire() can wait for teardown before the new owner loads.
  onEvict?: () => void | Promise<void>;
  // Called on every other registered owner once one takes the player, so a
  // released owner can drop what it kept, such as a failed play.
  onOtherAcquire?: () => void;
};

// One process-wide arbiter for nitro's single global player. Only this module
// attaches nitro listeners; it dispatches each event to the current owner, so
// two players never both react. Ownership hands off explicitly on acquire().
const handlers: Partial<Record<NitroOwner, NitroHandlers>> = {};
let currentOwner: NitroOwner | null = null;
// In-flight start promise, coalesced so concurrent callers (athkar + quran both
// funnel here on init) await the same run instead of double-registering nitro
// listeners, which would fire every handler twice.
let startPromise: Promise<void> | null = null;

const register = (owner: NitroOwner, h: NitroHandlers): void => {
  handlers[owner] = h;
};

const ensureStarted = async (): Promise<void> => {
  if (startPromise) return startPromise;
  startPromise = (async () => {
    TrackPlayer.onChangeTrack((track: TrackItem, reason?: Reason) => {
      if (currentOwner) handlers[currentOwner]?.onChangeTrack?.(track, reason);
    });
    TrackPlayer.onPlaybackStateChange((state: TrackPlayerState, reason?: Reason) => {
      if (currentOwner) handlers[currentOwner]?.onPlaybackStateChange?.(state, reason);
    });
    TrackPlayer.onPlaybackProgressChange(
      (position: number, totalDuration: number, isManuallySeeked?: boolean) => {
        if (currentOwner)
          handlers[currentOwner]?.onProgress?.(position, totalDuration, isManuallySeeked ?? false);
      }
    );
    // First activation of the audio session — deferred to the first play() so
    // opening the app doesn't interrupt other apps' audio. If this logs at launch,
    // something initialized a player before playback started.
    log.i("Session", "configuring audio session (first activation)");
    await TrackPlayer.configure({
      showInNotification: true,
      androidAutoEnabled: false,
      carPlayEnabled: false,
    });
    if (Platform.OS === "android" && Platform.Version >= 33) {
      await PermissionsAndroid.request("android.permission.POST_NOTIFICATIONS" as never).catch(
        () => {}
      );
    }
    log.d("Session", "nitro session started");
  })().catch((error) => {
    // Let a later caller retry instead of getting stuck on a failed start forever.
    startPromise = null;
    throw error;
  });
  return startPromise;
};

// Awaits the outgoing owner's teardown before handing the player over, so the
// new owner never loads its queue while the old one is still deleting its own.
const acquire = async (owner: NitroOwner): Promise<void> => {
  if (currentOwner === owner) return;
  if (currentOwner) {
    log.i("Session", `evicting ${currentOwner} for ${owner}`);
    // Pause before teardown so the outgoing owner's audio can't keep sounding
    // during the incoming owner's (possibly slow) build, or orphan if it fails.
    await TrackPlayer.pause().catch(() => {});
    await handlers[currentOwner]?.onEvict?.();
  }
  currentOwner = owner;
  for (const [other, h] of Object.entries(handlers)) {
    if (other !== owner) h.onOtherAcquire?.();
  }
};

const release = (owner: NitroOwner): void => {
  if (currentOwner === owner) currentOwner = null;
};

const owns = (owner: NitroOwner): boolean => currentOwner === owner;
const current = (): NitroOwner | null => currentOwner;

const __resetForTest = (): void => {
  currentOwner = null;
  startPromise = null;
  delete handlers.athkar;
  delete handlers.quran;
  delete handlers.preview;
};

export const nitroSession = {
  register,
  ensureStarted,
  acquire,
  release,
  owns,
  current,
  __resetForTest,
};

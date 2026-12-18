import { AUDIO_OWNER, AUDIO_STATE } from "@/constants/AudioEngine";
import type { LogEventSpec } from "@/constants/LogEvents";

export const AUDIO_PAUSE_REASON = {
  USER: "user",
  INTERRUPTION: "interruption",
  ROUTE_CHANGE: "route_change",
  ERROR: "error",
  END: "end",
  UNKNOWN: "unknown",
} as const;
export type AudioPauseReason = (typeof AUDIO_PAUSE_REASON)[keyof typeof AUDIO_PAUSE_REASON];

export const AUDIO_LOG_OPERATION = {
  CARD: "card",
  RESUME: "resume",
  EVICT: "evict",
  OUTPUT_LISTENER: "output_listener",
  OUTPUT_READ: "output_read",
  OUTPUT_SUBSCRIBE: "output_subscribe",
  SYNC_RATE: "sync_rate",
  START_AND_JUMP: "start_and_jump",
  REPEAT: "repeat",
} as const;

export type AudioLogOperation = (typeof AUDIO_LOG_OPERATION)[keyof typeof AUDIO_LOG_OPERATION];

export const AUDIO_LOG_EVENT = {
  AUDIO_PAUSED: {
    name: "audio.paused",
    area: "app",
    level: "INFO",
    fields: {
      owner: AUDIO_OWNER,
      track: "number",
      reason: AUDIO_PAUSE_REASON,
      inferred: "boolean",
    },
  },
  AUDIO_BACKGROUNDED: {
    name: "audio.backgrounded",
    area: "app",
    level: "INFO",
    fields: { owner: AUDIO_OWNER, track: "number", state: AUDIO_STATE },
  },
  AUDIO_PAUSE_FAILED: {
    name: "audio.pause_failed",
    area: "app",
    level: "WARN",
    fields: { owner: AUDIO_OWNER, track: "number" },
  },
  AUDIO_TRACK_FAILED: {
    name: "audio.track_failed",
    area: "app",
    level: "ERROR",
    fields: { owner: AUDIO_OWNER, track: "number" },
  },
  AUDIO_QURAN_TRACK_FAILED: {
    name: "audio.quran_track_failed",
    area: "app",
    level: "ERROR",
    fields: { surah: "number", ayah: "number" },
  },
  AUDIO_AYAH_PROGRESS: {
    name: "audio.ayah_progress",
    area: "app",
    level: "DEBUG",
    fields: { surah: "number", ayah: "number", position_ms: "number", duration_ms: "number" },
  },
  AUDIO_OPERATION_FAILED: {
    name: "audio.operation_failed",
    area: "app",
    level: "WARN",
    fields: { operation: AUDIO_LOG_OPERATION },
  },
} as const satisfies Record<string, LogEventSpec>;

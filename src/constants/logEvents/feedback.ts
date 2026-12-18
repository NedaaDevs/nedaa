import type { LogArea, LogEventSpec, LogLevel } from "@/constants/LogEvents";

export const FEEDBACK_SEND_SOURCE = {
  SETTINGS: "settings",
  CRASH_PROMPT: "crash_prompt",
} as const;
export type FeedbackSendSource = (typeof FEEDBACK_SEND_SOURCE)[keyof typeof FEEDBACK_SEND_SOURCE];

export const FEEDBACK_LOG_EVENT = {
  FEEDBACK_SEND_FAILED: {
    name: "feedback.send_failed",
    area: "app" satisfies LogArea,
    level: "ERROR" satisfies LogLevel,
    fields: { source: FEEDBACK_SEND_SOURCE },
  },
} as const satisfies Record<string, LogEventSpec>;

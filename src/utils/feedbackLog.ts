import { LOG_EVENT } from "@/constants/LogEvents";
import type { FeedbackSendSource } from "@/constants/logEvents/feedback";
import { AppLogger } from "@/utils/appLogger";

export const logFeedbackSendFailure = (source: FeedbackSendSource): void => {
  try {
    AppLogger.event(LOG_EVENT.FEEDBACK_SEND_FAILED, { source });
  } catch {
    // The send controls recover even when logging fails.
  }
};

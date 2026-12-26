import { postSurvey, SurveyApiError } from "@/api/surveys.api";
import { readSurveyFacts } from "@/services/surveyFacts";
import { useFeedbackPromptsStore, type QueuedPrompt } from "@/stores/feedbackPrompts";
import { AppLogger } from "@/utils/appLogger";
import { responseBody } from "@/utils/surveyPayload";

const log = AppLogger.create("feedback-prompts");
const TAG = "Queue";

/** The server read the answers and will never take them. */
const REFUSED: readonly number[] = [400, 422];

const send = (item: QueuedPrompt): Promise<void> =>
  postSurvey(responseBody(item, readSurveyFacts(Date.now())));

const isRefused = (error: unknown): boolean => {
  if (!(error instanceof SurveyApiError) || !REFUSED.includes(error.status)) return false;
  log.e(TAG, `refused with ${error.status}; dropped`);
  return true;
};

let sending: Promise<void> | null = null;

const sendAll = async (items: readonly QueuedPrompt[]): Promise<void> => {
  for (const item of items) {
    try {
      await send(item);
    } catch (error) {
      if (!isRefused(error)) {
        // Kept, with the rest behind it, for the next opening.
        log.w(TAG, `not sent, kept for later: ${String(error)}`);
        return;
      }
    }
    useFeedbackPromptsStore.getState().markDelivered(item.clientKey, item.revision);
  }
};

const startSending = (items: readonly QueuedPrompt[]): Promise<void> => {
  sending ??= sendAll(items).finally(() => {
    sending = null;
  });
  return sending;
};

/** Sends what waits. Development builds and trial runs send nothing by themselves. */
export const sendQueuedPrompts = async (): Promise<void> => {
  if (__DEV__) return;
  await startSending(useFeedbackPromptsStore.getState().queue.filter(({ held }) => !held));
};

/** Sends everything that waits, trial runs included, when asked by hand. */
export const sendQueuedPromptsNow = (): Promise<void> =>
  startSending(useFeedbackPromptsStore.getState().queue);

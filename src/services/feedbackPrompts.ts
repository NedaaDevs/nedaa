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

type Flush = {
  /** Takes in trial runs, which only a request by hand sends. */
  withHeld: boolean;
};

let sending: Promise<void> | null = null;
/** What to send next; a request made during a pass waits here for its end. */
let requested: Flush | null = null;

/** The newest answers waiting under a key; none once they left the queue. */
const waitingFor = (clientKey: string): QueuedPrompt | undefined =>
  useFeedbackPromptsStore.getState().queue.find((item) => item.clientKey === clientKey);

/** Sends one by one; false when the rest is kept for the next opening. */
const sendAll = async ({ withHeld }: Flush): Promise<boolean> => {
  const due = useFeedbackPromptsStore.getState().queue.filter(({ held }) => withHeld || !held);
  for (const { clientKey } of due) {
    const item = waitingFor(clientKey);
    if (item === undefined) continue;
    try {
      await send(item);
    } catch (error) {
      if (!isRefused(error)) {
        log.w(TAG, `not sent, kept for later: ${String(error)}`);
        return false;
      }
    }
    useFeedbackPromptsStore.getState().markDelivered(clientKey, item.revision);
  }
  return true;
};

const sendRequested = async (): Promise<void> => {
  try {
    while (requested !== null) {
      const flush: Flush = requested;
      requested = null;
      if (!(await sendAll(flush))) return;
    }
  } finally {
    requested = null;
    sending = null;
  }
};

const startSending = (withHeld: boolean): Promise<void> => {
  requested = { withHeld: withHeld || (requested?.withHeld ?? false) };
  sending ??= sendRequested();
  return sending;
};

/** Sends what waits. Development builds and trial runs send nothing by themselves. */
export const sendQueuedPrompts = async (): Promise<void> => {
  if (__DEV__) return;
  await startSending(false);
};

/** Sends everything that waits, trial runs included, when asked by hand. */
export const sendQueuedPromptsNow = (): Promise<void> => startSending(true);

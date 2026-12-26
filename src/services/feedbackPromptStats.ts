import { postSurvey } from "@/api/surveys.api";
import type { PromptAudience, PromptTap } from "@/constants/FeedbackPrompts";
import { surveyPlatform } from "@/services/surveyFacts";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { declineBody } from "@/utils/surveyPayload";
import { mayCountUsage } from "@/utils/usageCounting";

// Best-effort count, fire-and-forget by contract: never awaited, never retried,
// never user-visible. Development builds and trial runs don't send.
export const trackDecline = (tap: PromptTap, audience: PromptAudience): void => {
  try {
    if (__DEV__ || useFeedbackPromptsStore.getState().rehearsing) return;
    if (!mayCountUsage()) return;
    postSurvey(declineBody(tap, audience, surveyPlatform())).catch(() => {});
  } catch {
    // stats must never affect the prompt
  }
};

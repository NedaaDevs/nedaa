import { SURVEYS } from "@/constants/ApiRoutes";
import { SURVEY_USER_AGENT } from "@/constants/FeedbackPrompts";
import type { SurveyBody } from "@/utils/surveyPayload";

// The base already includes the /v3 prefix (see .env EXPO_PUBLIC_API_URL).
const API_URL = process.env.EXPO_PUBLIC_API_URL;

/** Status 0 means the request was never made. */
export class SurveyApiError extends Error {
  constructor(readonly status: number) {
    super(`survey not taken (${status})`);
    this.name = "SurveyApiError";
  }
}

export const postSurvey = async (body: SurveyBody): Promise<void> => {
  if (!API_URL) throw new SurveyApiError(0);
  const res = await fetch(`${API_URL}${SURVEYS.SUBMIT}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": SURVEY_USER_AGENT,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new SurveyApiError(res.status);
};

import {
  ANSWER_TEXT_LIMIT,
  CAME_FROM,
  HEARD_FROM,
  SURVEY_ID,
  SURVEY_QUESTION,
  SURVEY_TYPE,
  type PromptAudience,
  type PromptTap,
  type SurveyQuestion,
  type SurveyStore,
} from "@/constants/FeedbackPrompts";
import type { PlatformTypeValue } from "@/enums/app";
import type { PromptAnswers } from "@/utils/feedbackQuestions";

/** What is sent about the phone, rounded before it leaves. */
export type SurveyFacts = {
  readonly platform: PlatformTypeValue;
  readonly store: SurveyStore;
  readonly maker?: string;
  readonly model?: string;
  readonly osMajor: string;
  readonly appVersion: string;
  readonly appBuild?: string;
  readonly language: string;
  readonly upgradeWeek?: string;
  readonly installMonth?: string;
};

type SurveyAnswer = {
  readonly question: SurveyQuestion;
  readonly choices: readonly string[];
  readonly text?: string;
};

/** One person's answers at one revision. */
export type SurveyState = {
  readonly clientKey: string;
  readonly revision: number;
  readonly audience: PromptAudience;
  readonly answers: PromptAnswers;
};

const parsed = (iso: string | null): Date | null => {
  const time = iso === null ? Number.NaN : Date.parse(iso);
  return Number.isFinite(time) ? new Date(time) : null;
};

const padded = (value: number): string => String(value).padStart(2, "0");

/** The Monday of a date's week, in UTC. */
export const weekOf = (iso: string | null): string | undefined => {
  const day = parsed(iso);
  if (day === null) return undefined;
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  const monday = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - sinceMonday);
  return new Date(monday).toISOString().slice(0, 10);
};

const MONTHS_KEPT = 12;

/** A date's month; its year alone, as January, when over a year before `now`. */
export const monthOf = (iso: string | null, now: number): string | undefined => {
  const day = parsed(iso);
  if (day === null) return undefined;
  const today = new Date(now);
  const monthsAgo =
    (today.getUTCFullYear() - day.getUTCFullYear()) * 12 + today.getUTCMonth() - day.getUTCMonth();
  const month = monthsAgo > MONTHS_KEPT ? 1 : day.getUTCMonth() + 1;
  return `${day.getUTCFullYear()}-${padded(month)}`;
};

/** A version's first number. */
export const majorOf = (version: string): string => version.split(".")[0];

/** A locale's language, without its region. */
export const languageOf = (locale: string): string => locale.split(/[-_]/)[0].toLowerCase();

const BUILD = /^\d{1,10}$/;

/** A build number the server takes; anything else is left out. */
export const buildOf = (build: string | null): string | undefined =>
  build !== null && BUILD.test(build) ? build : undefined;

const written = (text: string): string | undefined =>
  text.trim().slice(0, ANSWER_TEXT_LIMIT) || undefined;

const answered = (
  question: SurveyQuestion,
  choices: readonly string[],
  text?: string
): readonly SurveyAnswer[] => {
  if (choices.length === 0 && text === undefined) return [];
  return [{ question, choices, ...(text === undefined ? {} : { text }) }];
};

const one = (choice: string | null): readonly string[] => (choice === null ? [] : [choice]);

/** The answers as the server names them; unanswered questions are left out. */
export const surveyAnswers = (answers: PromptAnswers): readonly SurveyAnswer[] => [
  ...answered(SURVEY_QUESTION.OPINION, one(answers.opinion)),
  ...answered(SURVEY_QUESTION.REASONS, answers.reasons, written(answers.reasonText)),
  ...answered(SURVEY_QUESTION.WISHES, answers.wishes, written(answers.wishText)),
  ...answered(
    SURVEY_QUESTION.SOURCE,
    one(answers.source),
    answers.source === HEARD_FROM.OTHER ? written(answers.sourceText) : undefined
  ),
];

export const responseBody = (state: SurveyState, facts: SurveyFacts) => ({
  survey: SURVEY_ID,
  type: SURVEY_TYPE.RESPONSE,
  key: state.clientKey,
  revision: state.revision,
  cameFrom: CAME_FROM[state.audience],
  facts,
  answers: surveyAnswers(state.answers),
});

export const declineBody = (
  tap: PromptTap,
  audience: PromptAudience,
  platform: PlatformTypeValue
) => ({
  survey: SURVEY_ID,
  type: SURVEY_TYPE.DECLINE,
  platform,
  cameFrom: CAME_FROM[audience],
  tap,
});

export type SurveyBody = ReturnType<typeof responseBody> | ReturnType<typeof declineBody>;

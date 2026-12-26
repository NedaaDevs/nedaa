import {
  ANSWER_TEXT_LIMIT,
  CAME_FROM,
  HEARD_FROM,
  OPINION,
  PROMPT_AUDIENCE,
  PROMPT_TAP,
  REASON,
  SURVEY_ID,
  SURVEY_QUESTION,
  SURVEY_STORE,
  SURVEY_TYPE,
  WISH,
} from "@/constants/FeedbackPrompts";
import { AppLocale, PlatformType } from "@/enums/app";
import { chooseOpinion, NO_ANSWERS, toggleReason } from "@/utils/feedbackQuestions";
import {
  buildOf,
  declineBody,
  languageOf,
  majorOf,
  monthOf,
  responseBody,
  surveyAnswers,
  weekOf,
} from "@/utils/surveyPayload";

const { UPGRADER, NEW_USER } = PROMPT_AUDIENCE;
const FACTS = {
  platform: PlatformType.ANDROID,
  store: SURVEY_STORE.PLAY,
  osMajor: "16",
  appVersion: "3.0.0",
  language: AppLocale.AR,
} as const;

describe("rounding", () => {
  it.each([
    ["2026-12-21T00:00:00Z", "2026-12-21"],
    ["2026-12-24T15:30:00Z", "2026-12-21"],
    ["2026-12-27T23:59:59Z", "2026-12-21"],
    ["2027-01-01T08:00:00Z", "2026-12-28"],
  ])("gives %s the Monday of its week", (date, monday) => {
    expect(weekOf(date)).toBe(monday);
  });

  it("gives the month, and only the year once over a year back", () => {
    const now = Date.parse("2026-12-26T00:00:00Z");
    expect(monthOf("2026-05-17T10:00:00Z", now)).toBe("2026-05");
    expect(monthOf("2025-12-02T10:00:00Z", now)).toBe("2025-12");
    expect(monthOf("2025-11-30T10:00:00Z", now)).toBe("2025-01");
    expect(monthOf("2024-05-17T10:00:00Z", now)).toBe("2024-01");
  });

  it("leaves out a date it cannot read", () => {
    expect(weekOf(null)).toBeUndefined();
    expect(weekOf("soon")).toBeUndefined();
    expect(monthOf(null, Date.now())).toBeUndefined();
  });

  it("keeps the major number and the language alone", () => {
    expect(majorOf("27.2.1")).toBe("27");
    expect(majorOf("16")).toBe("16");
    expect(languageOf("ar-SA")).toBe("ar");
    expect(languageOf("EN_us")).toBe("en");
  });

  it("sends a build only as digits", () => {
    expect(buildOf("412")).toBe("412");
    expect(buildOf("412-beta")).toBeUndefined();
    expect(buildOf("12345678901")).toBeUndefined();
    expect(buildOf(null)).toBeUndefined();
  });
});

describe("answers", () => {
  it("names each answered question and leaves out the rest", () => {
    const answers = toggleReason(chooseOpinion(NO_ANSWERS, OPINION.DISLIKE), REASON.SLOWER);
    expect(surveyAnswers(answers)).toEqual([
      { question: SURVEY_QUESTION.OPINION, choices: [OPINION.DISLIKE] },
      { question: SURVEY_QUESTION.REASONS, choices: [REASON.SLOWER] },
    ]);
    expect(surveyAnswers(NO_ANSWERS)).toEqual([]);
  });

  it("sends typed text with no choice beside it, trimmed and capped", () => {
    expect(surveyAnswers({ ...NO_ANSWERS, reasonText: " the old list " })).toEqual([
      { question: SURVEY_QUESTION.REASONS, choices: [], text: "the old list" },
    ]);
    const [wish] = surveyAnswers({
      ...NO_ANSWERS,
      wishes: [WISH.OTHER],
      wishText: "a".repeat(900),
    });
    expect(wish.text).toHaveLength(ANSWER_TEXT_LIMIT);
  });

  it("sends where-from text only while that answer is chosen", () => {
    const typed = { ...NO_ANSWERS, source: HEARD_FROM.OTHER, sourceText: "a podcast" };
    expect(surveyAnswers(typed)).toEqual([
      { question: SURVEY_QUESTION.SOURCE, choices: [HEARD_FROM.OTHER], text: "a podcast" },
    ]);
    expect(surveyAnswers({ ...typed, source: HEARD_FROM.FRIEND })).toEqual([
      { question: SURVEY_QUESTION.SOURCE, choices: [HEARD_FROM.FRIEND] },
    ]);
    expect(surveyAnswers({ ...typed, source: null })).toEqual([]);
  });
});

describe("bodies", () => {
  it("builds a response under the server's names", () => {
    const state = {
      clientKey: "k-1",
      revision: 3,
      audience: NEW_USER,
      answers: { ...NO_ANSWERS, source: HEARD_FROM.AI },
    };
    expect(responseBody(state, FACTS)).toEqual({
      survey: SURVEY_ID,
      type: SURVEY_TYPE.RESPONSE,
      key: "k-1",
      revision: 3,
      cameFrom: CAME_FROM[NEW_USER],
      facts: FACTS,
      answers: [{ question: SURVEY_QUESTION.SOURCE, choices: [HEARD_FROM.AI] }],
    });
  });

  it("builds a decline with the tap and nothing about the phone", () => {
    expect(declineBody(PROMPT_TAP.CARD_CLOSED, UPGRADER, PlatformType.IOS)).toEqual({
      survey: SURVEY_ID,
      type: SURVEY_TYPE.DECLINE,
      platform: PlatformType.IOS,
      cameFrom: CAME_FROM[UPGRADER],
      tap: PROMPT_TAP.CARD_CLOSED,
    });
  });
});

import { MINUTE_MS } from "@/constants/AudioPlayer";
import { ONE_DAY_MS } from "@/utils/phase";

/** The survey the prompts answer, as the server names it. */
export const SURVEY_ID = "app-experience";

export const SURVEY_TYPE = {
  RESPONSE: "response",
  DECLINE: "decline",
} as const;

export const SURVEY_QUESTION = {
  OPINION: "opinion",
  REASONS: "reasons",
  WISHES: "wishes",
  SOURCE: "source",
} as const;
export type SurveyQuestion = (typeof SURVEY_QUESTION)[keyof typeof SURVEY_QUESTION];

export const SURVEY_STORE = {
  APP_STORE: "app_store",
  PLAY: "play",
  APPGALLERY: "appgallery",
  /** The build without Google or Huawei services. */
  FOSS: "foss",
} as const;
export type SurveyStore = (typeof SURVEY_STORE)[keyof typeof SURVEY_STORE];

/** Names the app and nothing about the phone. */
export const SURVEY_USER_AGENT = "Nedaa";

export const PROMPT_AUDIENCE = {
  UPGRADER: "upgrader",
  NEW_USER: "new_user",
} as const;
export type PromptAudience = (typeof PROMPT_AUDIENCE)[keyof typeof PROMPT_AUDIENCE];

/** Each audience under the name the server knows it by. */
export const CAME_FROM = {
  [PROMPT_AUDIENCE.UPGRADER]: "upgrade",
  [PROMPT_AUDIENCE.NEW_USER]: "new",
} as const satisfies Record<PromptAudience, string>;

/** The values below are sent as they are, so they stay the same in every language. */
export const OPINION = {
  LIKE: "like",
  OK: "ok",
  DISLIKE: "dislike",
  PREVIOUS: "previous",
} as const;
export type Opinion = (typeof OPINION)[keyof typeof OPINION];

export const REASON = {
  NEW_LOOK: "new_look",
  EASIER: "easier_to_use",
  PRAYER_TIMES: "prayer_times",
  TODAY: "today_screen",
  ALARMS: "alarms",
  ATHKAR: "athkar",
  QURAN: "quran",
  WIDGETS: "widgets",
  CANT_FIND: "cant_find",
  MISSING: "missing_or_changed",
  DISLIKE_LOOK: "dislike_new_look",
  BROKEN: "stopped_working",
  SLOWER: "slower",
  HARD_TO_READ: "hard_to_read",
  OTHER: "something_else",
  NOTHING: "nothing_in_particular",
} as const;
export type Reason = (typeof REASON)[keyof typeof REASON];

export const WISH = {
  KHATMAH: "khatmah_plan",
  PRAYER_LOG: "prayer_log",
  GREETING_CARDS: "greeting_cards",
  WATCH: "watch",
  OTHER: "something_else",
  NOTHING: "nothing_for_now",
} as const;
export type Wish = (typeof WISH)[keyof typeof WISH];

export const HEARD_FROM = {
  FRIEND: "family_or_friend",
  STORE: "app_store",
  SOCIAL: "social_media",
  COMMUNITY: "mosque_or_community",
  SEARCH: "web_search",
  AI: "ai_assistant",
  FORGOT: "dont_remember",
  OTHER: "somewhere_else",
} as const;
export type HeardFrom = (typeof HEARD_FROM)[keyof typeof HEARD_FROM];

const LIKED: readonly Reason[] = [
  REASON.NEW_LOOK,
  REASON.EASIER,
  REASON.PRAYER_TIMES,
  REASON.TODAY,
  REASON.ALARMS,
  REASON.ATHKAR,
  REASON.QURAN,
  REASON.WIDGETS,
  REASON.OTHER,
];

const BOTHERS: readonly Reason[] = [
  REASON.CANT_FIND,
  REASON.MISSING,
  REASON.DISLIKE_LOOK,
  REASON.BROKEN,
  REASON.SLOWER,
  REASON.HARD_TO_READ,
  REASON.OTHER,
];

export const REASONS_FOR: Readonly<Record<Opinion, readonly Reason[]>> = {
  [OPINION.LIKE]: LIKED,
  [OPINION.OK]: [...BOTHERS, REASON.NOTHING],
  [OPINION.DISLIKE]: BOTHERS,
  [OPINION.PREVIOUS]: BOTHERS,
};

/** Shown in an order drawn once per person. */
export const SHUFFLED_WISHES: readonly Wish[] = [
  WISH.KHATMAH,
  WISH.PRAYER_LOG,
  WISH.GREETING_CARDS,
  WISH.WATCH,
];
/** Always last, in this order. */
export const FIXED_WISHES: readonly Wish[] = [WISH.OTHER, WISH.NOTHING];

export const PROMPT_STEP = {
  INVITE: "invite",
  OPINION: "opinion",
  REASON: "reason",
  THANKS: "thanks",
  WISHES: "wishes",
  SOURCE: "source",
  END: "end",
} as const;
export type PromptStep = (typeof PROMPT_STEP)[keyof typeof PROMPT_STEP];

/** The steps that ask something. */
export const QUESTION_STEPS = [
  PROMPT_STEP.OPINION,
  PROMPT_STEP.REASON,
  PROMPT_STEP.WISHES,
  PROMPT_STEP.SOURCE,
] as const;
export type QuestionStep = (typeof QUESTION_STEPS)[number];

/** Where the questions open from. */
export const PROMPT_ENTRY = {
  INVITE: "invite",
  QUESTIONS: "questions",
  MORE: "more",
} as const;
export type PromptEntry = (typeof PROMPT_ENTRY)[keyof typeof PROMPT_ENTRY];

/** Whose answers each entry takes. */
export const ENTRY_AUDIENCE = {
  [PROMPT_ENTRY.INVITE]: PROMPT_AUDIENCE.UPGRADER,
  [PROMPT_ENTRY.QUESTIONS]: PROMPT_AUDIENCE.UPGRADER,
  [PROMPT_ENTRY.MORE]: PROMPT_AUDIENCE.NEW_USER,
} as const satisfies Record<PromptEntry, PromptAudience>;

/** The taps that decline the questions. Each is counted, with nothing else. */
export const PROMPT_TAP = {
  NOT_NOW: "not_now",
  CARD_CLOSED: "card_closed",
} as const;
export type PromptTap = (typeof PROMPT_TAP)[keyof typeof PROMPT_TAP];

/** Where one prompt stands: still due, resting as a card on Today, or over. */
export const PROMPT_STATE = {
  WAITING: "waiting",
  CARD: "card",
  CLOSED: "closed",
} as const;
export type PromptState = (typeof PROMPT_STATE)[keyof typeof PROMPT_STATE];

export const ANSWER_TEXT_LIMIT = 500;

/** Days on this major, and days it was opened on, before a prompt is due. */
export const PROMPT_MIN_AGE_MS = 7 * ONE_DAY_MS;
export const PROMPT_MIN_OPENED_DAYS = 4;
/** The new-user card gives its days back to the rating after this many. */
export const MORE_CARD_MAX_DAYS = 3;

/** No prompt opens this close to a prayer. */
export const PRAYER_QUIET_BEFORE_MS = 15 * MINUTE_MS;
export const PRAYER_QUIET_AFTER_MS = 30 * MINUTE_MS;

/** An opening settles this long before the invitation looks at it. */
export const INVITE_SETTLE_MS = 800;

/** Moments after which the store's own dialog may be asked for. */
export const RATING_MOMENT = {
  ATHKAR: "athkar",
  UMRAH: "umrah",
  RETURN_TO_TODAY: "return_to_today",
} as const;
export type RatingMoment = (typeof RATING_MOMENT)[keyof typeof RATING_MOMENT];

export const RATING_MIN_LAUNCHES = 5;
export const RATING_GAP_MS = 120 * ONE_DAY_MS;
export const RATING_SETTLE_MS = 2_000;
/** A moment noted longer ago than this did not end by leaving its screen. */
export const RATING_MOMENT_FRESH_MS = 5_000;
export const RATING_MIN_IN_APP_MS = 20_000;

/** How long a one-answer question shows the choice before it moves on. */
export const CHOICE_SHOWN_MS = 300;
/** The tail of that time, in which the answered question fades out. */
export const CHOICE_FADE_MS = 160;

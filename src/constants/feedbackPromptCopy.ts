import {
  HEARD_FROM,
  OPINION,
  REASON,
  WISH,
  type HeardFrom,
  type Opinion,
  type Reason,
  type Wish,
} from "@/constants/FeedbackPrompts";

/** Locale key of each answer's name. */
export const OPINION_LABEL = {
  [OPINION.LIKE]: "feedbackPrompts.opinion.like",
  [OPINION.OK]: "feedbackPrompts.opinion.ok",
  [OPINION.DISLIKE]: "feedbackPrompts.opinion.dislike",
  [OPINION.PREVIOUS]: "feedbackPrompts.opinion.previous",
} as const satisfies Record<Opinion, string>;

export const REASON_LABEL = {
  [REASON.NEW_LOOK]: "feedbackPrompts.reason.newLook",
  [REASON.EASIER]: "feedbackPrompts.reason.easier",
  [REASON.PRAYER_TIMES]: "feedback.area.prayerTimes",
  [REASON.TODAY]: "feedbackPrompts.reason.today",
  [REASON.ALARMS]: "feedback.area.alarms",
  [REASON.ATHKAR]: "feedback.area.athkar",
  [REASON.QURAN]: "feedback.area.quran",
  [REASON.WIDGETS]: "feedback.area.widgets",
  [REASON.CANT_FIND]: "feedbackPrompts.reason.cantFind",
  [REASON.MISSING]: "feedbackPrompts.reason.missing",
  [REASON.DISLIKE_LOOK]: "feedbackPrompts.reason.dislikeLook",
  [REASON.BROKEN]: "feedbackPrompts.reason.broken",
  [REASON.SLOWER]: "feedbackPrompts.reason.slower",
  [REASON.HARD_TO_READ]: "feedbackPrompts.reason.hardToRead",
  [REASON.OTHER]: "feedback.type.other",
  [REASON.NOTHING]: "feedbackPrompts.reason.nothing",
} as const satisfies Record<Reason, string>;

/** What the second question asks after each opinion. */
export const REASON_TITLE = {
  [OPINION.LIKE]: "feedbackPrompts.reason.title.like",
  [OPINION.OK]: "feedbackPrompts.reason.title.ok",
  [OPINION.DISLIKE]: "feedbackPrompts.reason.title.dislike",
  [OPINION.PREVIOUS]: "feedbackPrompts.reason.title.dislike",
} as const satisfies Record<Opinion, string>;

export const WISH_LABEL = {
  [WISH.KHATMAH]: "feedbackPrompts.wish.khatmah",
  [WISH.PRAYER_LOG]: "feedbackPrompts.wish.prayerLog",
  [WISH.GREETING_CARDS]: "feedbackPrompts.wish.greetingCards",
  [WISH.WATCH]: "feedbackPrompts.wish.watch",
  [WISH.OTHER]: "feedback.type.other",
  [WISH.NOTHING]: "feedbackPrompts.wish.nothing",
} as const satisfies Record<Wish, string>;

export const HEARD_FROM_LABEL = {
  [HEARD_FROM.FRIEND]: "feedbackPrompts.source.friend",
  [HEARD_FROM.STORE]: "feedbackPrompts.source.store",
  [HEARD_FROM.SOCIAL]: "feedbackPrompts.source.social",
  [HEARD_FROM.COMMUNITY]: "feedbackPrompts.source.community",
  [HEARD_FROM.SEARCH]: "feedbackPrompts.source.search",
  [HEARD_FROM.AI]: "feedbackPrompts.source.ai",
  [HEARD_FROM.FORGOT]: "feedbackPrompts.source.forgot",
  [HEARD_FROM.OTHER]: "feedbackPrompts.source.other",
} as const satisfies Record<HeardFrom, string>;

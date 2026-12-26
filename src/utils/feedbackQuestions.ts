import {
  FIXED_WISHES,
  HEARD_FROM,
  OPINION,
  PROMPT_AUDIENCE,
  PROMPT_STEP,
  REASON,
  REASONS_FOR,
  SHUFFLED_WISHES,
  WISH,
  type HeardFrom,
  type Opinion,
  type PromptAudience,
  type PromptStep,
  type QuestionStep,
  type Reason,
  type Wish,
} from "@/constants/FeedbackPrompts";

export type PromptAnswers = {
  readonly opinion: Opinion | null;
  readonly reasons: readonly Reason[];
  readonly reasonText: string;
  readonly wishes: readonly Wish[];
  readonly wishText: string;
  readonly source: HeardFrom | null;
  readonly sourceText: string;
};

export const NO_ANSWERS: PromptAnswers = {
  opinion: null,
  reasons: [],
  reasonText: "",
  wishes: [],
  wishText: "",
  source: null,
  sourceText: "",
};

const EMPTY_FOR: Readonly<Record<QuestionStep, Partial<PromptAnswers>>> = {
  // The reasons answer the opinion, so they go with it.
  [PROMPT_STEP.OPINION]: { opinion: null, reasons: [], reasonText: "" },
  [PROMPT_STEP.REASON]: { reasons: [], reasonText: "" },
  [PROMPT_STEP.WISHES]: { wishes: [], wishText: "" },
  [PROMPT_STEP.SOURCE]: { source: null, sourceText: "" },
};

export const clearAnswer = (answers: PromptAnswers, step: QuestionStep): PromptAnswers => ({
  ...answers,
  ...EMPTY_FOR[step],
});

/** Reasons only carry over between opinions that offer the same ones. */
export const chooseOpinion = (answers: PromptAnswers, opinion: Opinion): PromptAnswers =>
  answers.opinion === opinion ? answers : { ...clearAnswer(answers, PROMPT_STEP.OPINION), opinion };

// The exclusive choice clears the others, and any other choice clears it.
const toggle = <T extends string>(chosen: readonly T[], value: T, exclusive: T): readonly T[] => {
  if (chosen.includes(value)) return chosen.filter((item) => item !== value);
  if (value === exclusive) return [value];
  return [...chosen.filter((item) => item !== exclusive), value];
};

export const toggleReason = (answers: PromptAnswers, reason: Reason): PromptAnswers => ({
  ...answers,
  reasons: toggle(answers.reasons, reason, REASON.NOTHING),
});

export const toggleWish = (answers: PromptAnswers, wish: Wish): PromptAnswers => ({
  ...answers,
  wishes: toggle(answers.wishes, wish, WISH.NOTHING),
});

export const isAnswered = (answers: PromptAnswers, step: QuestionStep): boolean => {
  switch (step) {
    case PROMPT_STEP.OPINION:
      return answers.opinion !== null;
    case PROMPT_STEP.REASON:
      return answers.reasons.length > 0 || answers.reasonText.trim() !== "";
    case PROMPT_STEP.WISHES:
      return answers.wishes.length > 0 || answers.wishText.trim() !== "";
    case PROMPT_STEP.SOURCE:
      return answers.source !== null;
  }
};

/** A one-answer question is done at the tap, unless the answer is typed. */
export const answersAtTap = (answers: PromptAnswers, step: QuestionStep): boolean => {
  switch (step) {
    case PROMPT_STEP.OPINION:
      return answers.opinion !== null;
    case PROMPT_STEP.SOURCE:
      return answers.source !== null && answers.source !== HEARD_FROM.OTHER;
    case PROMPT_STEP.REASON:
    case PROMPT_STEP.WISHES:
      return false;
  }
};

/** Continue is drawn only where a tap does not move on by itself. */
export const needsContinue = (answers: PromptAnswers, step: QuestionStep): boolean => {
  switch (step) {
    case PROMPT_STEP.OPINION:
      return false;
    case PROMPT_STEP.SOURCE:
      return answers.source === HEARD_FROM.OTHER;
    case PROMPT_STEP.REASON:
    case PROMPT_STEP.WISHES:
      return true;
  }
};

const QUESTION_STEPS: readonly QuestionStep[] = [
  PROMPT_STEP.OPINION,
  PROMPT_STEP.REASON,
  PROMPT_STEP.WISHES,
  PROMPT_STEP.SOURCE,
];

export const isQuestion = (step: PromptStep): step is QuestionStep =>
  QUESTION_STEPS.some((question) => question === step);

export const hasAnswers = (answers: PromptAnswers): boolean =>
  QUESTION_STEPS.some((step) => isAnswered(answers, step));

/** The screen after `step`. With no opinion there is no reason to ask for. */
export const nextStep = (step: PromptStep, answers: PromptAnswers): PromptStep => {
  switch (step) {
    case PROMPT_STEP.INVITE:
      return PROMPT_STEP.OPINION;
    case PROMPT_STEP.OPINION:
      return answers.opinion === null ? PROMPT_STEP.THANKS : PROMPT_STEP.REASON;
    case PROMPT_STEP.REASON:
      return PROMPT_STEP.THANKS;
    case PROMPT_STEP.THANKS:
      return PROMPT_STEP.WISHES;
    case PROMPT_STEP.WISHES:
      return PROMPT_STEP.SOURCE;
    case PROMPT_STEP.SOURCE:
    case PROMPT_STEP.END:
      return PROMPT_STEP.END;
  }
};

/** The screen Back opens; null leaves the questions. */
export const previousStep = (step: PromptStep, audience: PromptAudience): PromptStep | null => {
  switch (step) {
    case PROMPT_STEP.REASON:
      return PROMPT_STEP.OPINION;
    case PROMPT_STEP.WISHES:
      return audience === PROMPT_AUDIENCE.UPGRADER ? PROMPT_STEP.THANKS : null;
    case PROMPT_STEP.SOURCE:
      return PROMPT_STEP.WISHES;
    default:
      return null;
  }
};

/** A question's place in its pair, counted from 1. */
export const questionPlace = (step: QuestionStep): { current: number; total: number } => ({
  current: step === PROMPT_STEP.OPINION || step === PROMPT_STEP.WISHES ? 1 : 2,
  total: 2,
});

export const reasonsFor = (answers: PromptAnswers): readonly Reason[] =>
  REASONS_FOR[answers.opinion ?? OPINION.OK];

/** Draws the wishes' order; `random` returns 0 up to 1, as Math.random does. */
export const drawWishOrder = (random: () => number): readonly Wish[] => {
  const order = [...SHUFFLED_WISHES];
  for (let last = order.length - 1; last > 0; last -= 1) {
    const pick = Math.floor(random() * (last + 1));
    [order[last], order[pick]] = [order[pick], order[last]];
  }
  return order;
};

export const wishesInOrder = (order: readonly Wish[]): readonly Wish[] => [
  ...order,
  ...FIXED_WISHES,
];

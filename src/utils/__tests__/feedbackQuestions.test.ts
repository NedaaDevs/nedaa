import {
  HEARD_FROM,
  OPINION,
  PROMPT_AUDIENCE,
  PROMPT_STEP,
  REASON,
  SHUFFLED_WISHES,
  WISH,
} from "@/constants/FeedbackPrompts";
import {
  answersAtTap,
  chooseOpinion,
  clearAnswer,
  drawWishOrder,
  hasAnswers,
  isAnswered,
  nextStep,
  NO_ANSWERS,
  previousStep,
  reasonsFor,
  toggleReason,
  toggleWish,
  wishesInOrder,
} from "@/utils/feedbackQuestions";

const { UPGRADER, NEW_USER } = PROMPT_AUDIENCE;

describe("the branch after the opinion", () => {
  it("asks what is liked, or what bothers", () => {
    const liked = reasonsFor(chooseOpinion(NO_ANSWERS, OPINION.LIKE));
    const bothers = reasonsFor(chooseOpinion(NO_ANSWERS, OPINION.DISLIKE));
    expect(liked).toContain(REASON.WIDGETS);
    expect(liked).not.toContain(REASON.SLOWER);
    expect(bothers).toContain(REASON.SLOWER);
    expect(bothers).not.toContain(REASON.NOTHING);
  });

  it("offers the same answers for OK, with one that means none", () => {
    const bothers = reasonsFor(chooseOpinion(NO_ANSWERS, OPINION.DISLIKE));
    expect(reasonsFor(chooseOpinion(NO_ANSWERS, OPINION.OK))).toEqual([...bothers, REASON.NOTHING]);
  });

  it("drops the reasons when the opinion changes, and keeps them when it does not", () => {
    const answered = toggleReason(chooseOpinion(NO_ANSWERS, OPINION.LIKE), REASON.QURAN);
    expect(chooseOpinion(answered, OPINION.LIKE)).toBe(answered);
    expect(chooseOpinion(answered, OPINION.DISLIKE).reasons).toEqual([]);
  });

  it("goes to the thank-you without a reason when the opinion was skipped", () => {
    expect(nextStep(PROMPT_STEP.OPINION, NO_ANSWERS)).toBe(PROMPT_STEP.THANKS);
    expect(nextStep(PROMPT_STEP.OPINION, chooseOpinion(NO_ANSWERS, OPINION.OK))).toBe(
      PROMPT_STEP.REASON
    );
  });
});

describe("the way through", () => {
  it("runs the two optional questions after the thank-you", () => {
    expect(nextStep(PROMPT_STEP.THANKS, NO_ANSWERS)).toBe(PROMPT_STEP.WISHES);
    expect(nextStep(PROMPT_STEP.WISHES, NO_ANSWERS)).toBe(PROMPT_STEP.SOURCE);
    expect(nextStep(PROMPT_STEP.SOURCE, NO_ANSWERS)).toBe(PROMPT_STEP.END);
  });

  it("goes back one question, and out from the first", () => {
    expect(previousStep(PROMPT_STEP.OPINION, UPGRADER)).toBeNull();
    expect(previousStep(PROMPT_STEP.REASON, UPGRADER)).toBe(PROMPT_STEP.OPINION);
    expect(previousStep(PROMPT_STEP.WISHES, UPGRADER)).toBe(PROMPT_STEP.THANKS);
    expect(previousStep(PROMPT_STEP.WISHES, NEW_USER)).toBeNull();
    expect(previousStep(PROMPT_STEP.SOURCE, NEW_USER)).toBe(PROMPT_STEP.WISHES);
  });
});

describe("many-answer questions", () => {
  it("adds and removes answers", () => {
    const two = toggleWish(toggleWish(NO_ANSWERS, WISH.WATCH), WISH.KHATMAH);
    expect(two.wishes).toEqual([WISH.WATCH, WISH.KHATMAH]);
    expect(toggleWish(two, WISH.WATCH).wishes).toEqual([WISH.KHATMAH]);
  });

  it("holds the answer that means none alone", () => {
    const none = toggleWish(toggleWish(NO_ANSWERS, WISH.WATCH), WISH.NOTHING);
    expect(none.wishes).toEqual([WISH.NOTHING]);
    expect(toggleWish(none, WISH.WATCH).wishes).toEqual([WISH.WATCH]);
    const nothing = toggleReason(toggleReason(NO_ANSWERS, REASON.SLOWER), REASON.NOTHING);
    expect(nothing.reasons).toEqual([REASON.NOTHING]);
  });

  it("clears a skipped question only", () => {
    const both = toggleWish(chooseOpinion(NO_ANSWERS, OPINION.OK), WISH.WATCH);
    const skipped = clearAnswer(both, PROMPT_STEP.WISHES);
    expect(isAnswered(skipped, PROMPT_STEP.WISHES)).toBe(false);
    expect(skipped.opinion).toBe(OPINION.OK);
  });
});

describe("the wishes' order", () => {
  it("moves the four ideas and keeps the last two in place", () => {
    const order = drawWishOrder(() => 0);
    expect(order).not.toEqual(SHUFFLED_WISHES);
    expect([...order].sort()).toEqual([...SHUFFLED_WISHES].sort());
    expect(wishesInOrder(order).slice(-2)).toEqual([WISH.OTHER, WISH.NOTHING]);
  });

  it("holds at the top of the random range", () => {
    expect(drawWishOrder(() => 0.999999)).toEqual(SHUFFLED_WISHES);
  });
});

describe("what is sent", () => {
  it("counts any one question as an answer", () => {
    expect(hasAnswers(NO_ANSWERS)).toBe(false);
    expect(hasAnswers({ ...NO_ANSWERS, reasonText: "  " })).toBe(false);
    expect(hasAnswers({ ...NO_ANSWERS, reasonText: "typed only" })).toBe(true);
    expect(hasAnswers({ ...NO_ANSWERS, sourceText: "typed only" })).toBe(false);
    expect(hasAnswers({ ...NO_ANSWERS, source: HEARD_FROM.SEARCH })).toBe(true);
  });

  it("is done at the tap only for a one-answer question with nothing to type", () => {
    const liked = { ...NO_ANSWERS, opinion: OPINION.LIKE };
    expect(answersAtTap(liked, PROMPT_STEP.OPINION)).toBe(true);
    expect(answersAtTap(NO_ANSWERS, PROMPT_STEP.OPINION)).toBe(false);
    expect(answersAtTap({ ...liked, reasons: [REASON.OTHER] }, PROMPT_STEP.REASON)).toBe(false);
    expect(answersAtTap({ ...NO_ANSWERS, wishes: [WISH.OTHER] }, PROMPT_STEP.WISHES)).toBe(false);
    expect(answersAtTap({ ...NO_ANSWERS, source: HEARD_FROM.SEARCH }, PROMPT_STEP.SOURCE)).toBe(
      true
    );
    expect(answersAtTap({ ...NO_ANSWERS, source: HEARD_FROM.OTHER }, PROMPT_STEP.SOURCE)).toBe(
      false
    );
  });
});

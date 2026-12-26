import {
  OPINION,
  PROMPT_AUDIENCE,
  PROMPT_MIN_OPENED_DAYS,
  PROMPT_STATE,
} from "@/constants/FeedbackPrompts";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { chooseOpinion, NO_ANSWERS } from "@/utils/feedbackQuestions";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const store = () => useFeedbackPromptsStore.getState();
const { UPGRADER, NEW_USER } = PROMPT_AUDIENCE;
const answerOnce = () => {
  store().begin(UPGRADER);
  store().answer(chooseOpinion(NO_ANSWERS, OPINION.LIKE));
  store().finish(true);
};

beforeEach(() => {
  resetMemoryKv();
  useFeedbackPromptsStore.setState(useFeedbackPromptsStore.getInitialState(), true);
  resetMemoryKv();
});

it("writes nothing until something happens", () => {
  expect(memoryKv.has(PERSIST_STORE.FEEDBACK_PROMPTS)).toBe(false);
});

it("counts each opened day once", () => {
  store().countDay("2027-2-1");
  store().countDay("2027-2-1");
  store().countDay("2027-2-2");
  expect(store().openedDates).toEqual(["2027-2-1", "2027-2-2"]);
});

it("counts a day met again after another one once", () => {
  for (const day of ["2027-2-1", "2027-2-2", "2027-2-1", "2027-2-2", "2027-2-1"]) {
    store().countDay(day);
  }
  expect(store().openedDates).toEqual(["2027-2-1", "2027-2-2"]);
  expect(store().lastOpenedDay).toBe("2027-2-1");
});

it("keeps no more days than a prompt needs, and still knows the latest", () => {
  const days = Array.from({ length: PROMPT_MIN_OPENED_DAYS + 3 }, (_, i) => `2027-2-${i + 1}`);
  for (const day of days) store().countDay(day);
  expect(store().openedDates).toHaveLength(PROMPT_MIN_OPENED_DAYS);
  expect(store().lastOpenedDay).toBe(days.at(-1));
});

it("loads a saved state that lists no days", async () => {
  const state = { invite: PROMPT_STATE.CARD, lastOpenedDay: "2027-2-1" };
  memoryKv.set(PERSIST_STORE.FEEDBACK_PROMPTS, JSON.stringify({ state, version: 0 }));
  await useFeedbackPromptsStore.persist.rehydrate();

  expect(store()).toMatchObject({ ...state, openedDates: [] });
  store().countDay("2027-2-2");
  expect(store().openedDates).toEqual(["2027-2-2"]);
});

it("saves an answer at its tap", () => {
  store().begin(UPGRADER);
  store().answer(chooseOpinion(NO_ANSWERS, OPINION.LIKE));
  const saved = JSON.parse(memoryKv.get(PERSIST_STORE.FEEDBACK_PROMPTS) ?? "{}");
  expect(saved.state.draft.answers.opinion).toBe(OPINION.LIKE);
});

it("queues one item for a person who left halfway, and closes the prompt", () => {
  store().presentInvite();
  store().begin(UPGRADER);
  store().answer(chooseOpinion(NO_ANSWERS, OPINION.OK));
  store().finish(false);
  store().finish(false);

  expect(store().queue).toHaveLength(1);
  expect(store().queue[0]).toMatchObject({
    held: false,
    revision: 1,
    audience: UPGRADER,
    answers: { opinion: OPINION.OK },
  });
  expect(store().invite).toBe(PROMPT_STATE.CLOSED);
});

it("queues nothing and keeps the card when nothing was answered", () => {
  store().presentInvite();
  store().begin(UPGRADER);
  store().finish(false);
  expect(store().queue).toEqual([]);
  expect(store().invite).toBe(PROMPT_STATE.CARD);
});

it("closes the prompt of a person who skipped to the end", () => {
  store().presentMore();
  store().begin(NEW_USER);
  store().finish(true);
  expect(store().queue).toEqual([]);
  expect(store().more).toBe(PROMPT_STATE.CLOSED);
});

it("queues nothing before a first answer, then each change as a newer revision", () => {
  store().begin(UPGRADER);
  store().stage();
  expect(store().queue).toEqual([]);

  store().answer(chooseOpinion(NO_ANSWERS, OPINION.LIKE));
  store().stage();
  store().stage();
  store().answer(chooseOpinion(NO_ANSWERS, OPINION.OK));
  store().stage();

  expect(store().queue).toHaveLength(1);
  expect(store().queue[0]).toMatchObject({ revision: 2, answers: { opinion: OPINION.OK } });
});

it("sends an emptied answer on, once an earlier one was queued", () => {
  store().begin(UPGRADER);
  store().answer(chooseOpinion(NO_ANSWERS, OPINION.LIKE));
  store().stage();
  store().answer(NO_ANSWERS);
  store().finish(false);
  expect(store().queue[0]).toMatchObject({ revision: 2, answers: NO_ANSWERS });
  expect(store().invite).toBe(PROMPT_STATE.CLOSED);
});

it("keeps a newer revision when an older one is delivered", () => {
  store().begin(UPGRADER);
  store().answer(chooseOpinion(NO_ANSWERS, OPINION.LIKE));
  store().stage();
  const { clientKey } = store().queue[0];
  store().answer(chooseOpinion(NO_ANSWERS, OPINION.OK));
  store().stage();

  store().markDelivered(clientKey, 1);
  expect(store().queue).toHaveLength(1);
  store().markDelivered(clientKey, 2);
  expect(store().queue).toEqual([]);
});

it("gives each message its own key and holds what a trial run makes", () => {
  answerOnce();
  store().rehearse();
  answerOnce();
  const [real, trial] = store().queue;
  expect(real.held).toBe(false);
  expect(trial.held).toBe(true);
  expect(real.clientKey).not.toBe(trial.clientKey);
});

it("draws the wishes' order once", () => {
  store().begin(UPGRADER);
  const { wishOrder } = store();
  store().begin(UPGRADER);
  expect(store().wishOrder).toBe(wishOrder);
});

it("resets to untouched", () => {
  store().rehearse();
  answerOnce();
  store().reset();
  expect(store()).toMatchObject({ queue: [], rehearsing: false, invite: PROMPT_STATE.WAITING });
});

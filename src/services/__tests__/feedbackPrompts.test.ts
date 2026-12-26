import {
  CAME_FROM,
  OPINION,
  PROMPT_AUDIENCE,
  SURVEY_ID,
  SURVEY_QUESTION,
  SURVEY_STORE,
  SURVEY_TYPE,
  SURVEY_USER_AGENT,
  type Opinion,
} from "@/constants/FeedbackPrompts";
import { PlatformType } from "@/enums/app";
import { sendQueuedPrompts, sendQueuedPromptsNow } from "@/services/feedbackPrompts";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { chooseOpinion, NO_ANSWERS } from "@/utils/feedbackQuestions";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
const mockFacts = {
  platform: PlatformType.IOS,
  store: SURVEY_STORE.APP_STORE,
  osMajor: "27",
  appVersion: "3.0.1",
};
jest.mock("@/services/surveyFacts", () => ({ readSurveyFacts: () => mockFacts }));

const fetchMock = jest.fn();
const store = () => useFeedbackPromptsStore.getState();
const reply = (status: number, body: unknown = {}) => ({
  ok: status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});
const accept = () => fetchMock.mockResolvedValue(reply(200, { ok: true }));

const answerIn = (prompts: typeof useFeedbackPromptsStore, opinion: Opinion = OPINION.LIKE) => {
  prompts.getState().begin(PROMPT_AUDIENCE.UPGRADER);
  prompts.getState().answer(chooseOpinion(NO_ANSWERS, opinion));
  prompts.getState().finish(true);
};

const url = process.env.EXPO_PUBLIC_API_URL;

beforeEach(() => {
  resetMemoryKv();
  store().reset();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  process.env.EXPO_PUBLIC_API_URL = url;
});

it("sends nothing by itself in a development build", async () => {
  answerIn(useFeedbackPromptsStore);
  await sendQueuedPrompts();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(store().queue).toHaveLength(1);
});

describe("with a server", () => {
  let sendNow: typeof sendQueuedPromptsNow;
  let sendByItself: typeof sendQueuedPrompts;
  let isolated: typeof useFeedbackPromptsStore;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_URL = "https://api.test/v3";
    jest.isolateModules(() => {
      const service = jest.requireActual<typeof import("@/services/feedbackPrompts")>(
        "@/services/feedbackPrompts"
      );
      sendNow = service.sendQueuedPromptsNow;
      sendByItself = service.sendQueuedPrompts;
      isolated = jest.requireActual<typeof import("@/stores/feedbackPrompts")>(
        "@/stores/feedbackPrompts"
      ).useFeedbackPromptsStore;
    });
    // Loading the modules puts the runtime's own fetch back.
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  const queue = () => isolated.getState().queue;

  it("sends the answers to the survey route, naming the app alone", async () => {
    accept();
    answerIn(isolated);
    await sendNow();

    const [address, init] = fetchMock.mock.calls[0];
    expect(address).toBe("https://api.test/v3/surveys");
    expect(init.headers["User-Agent"]).toBe(SURVEY_USER_AGENT);
    expect(JSON.parse(init.body)).toEqual({
      survey: SURVEY_ID,
      type: SURVEY_TYPE.RESPONSE,
      key: expect.any(String),
      revision: 1,
      cameFrom: CAME_FROM[PROMPT_AUDIENCE.UPGRADER],
      facts: mockFacts,
      answers: [{ question: SURVEY_QUESTION.OPINION, choices: [OPINION.LIKE] }],
    });
    expect(queue()).toEqual([]);
  });

  it.each([503, 429, 404])("keeps answers the server met with %s", async (status) => {
    fetchMock.mockResolvedValue(reply(status));
    answerIn(isolated);
    const before = queue();
    await sendNow();
    expect(queue()).toEqual(before);
  });

  it.each([400, 422])("lets go of answers refused with %s", async (status) => {
    fetchMock.mockResolvedValue(reply(status));
    answerIn(isolated);
    await sendNow();
    expect(queue()).toEqual([]);
  });

  /** Holds the first request open until it is answered with a status. */
  const holdFirst = () => {
    let answer: (status: number) => void = () => {};
    const first = new Promise((resolve) => {
      answer = (status) => resolve(reply(status));
    });
    accept();
    fetchMock.mockReturnValueOnce(first);
    return answer;
  };
  const stageOpinion = (opinion: Opinion) => {
    isolated.getState().answer(chooseOpinion(NO_ANSWERS, opinion));
    isolated.getState().stage();
  };
  const sentRevisions = () =>
    fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).revision);

  it("sends a revision asked for while an older one is on its way", async () => {
    const answerFirst = holdFirst();
    isolated.getState().begin(PROMPT_AUDIENCE.UPGRADER);
    stageOpinion(OPINION.LIKE);
    const pass = sendNow();
    stageOpinion(OPINION.OK);
    void sendNow();
    answerFirst(200);
    await pass;

    expect(sentRevisions()).toEqual([1, 2]);
    expect(queue()).toEqual([]);
  });

  it("leaves what was asked for during a failed pass to the next opening", async () => {
    const answerFirst = holdFirst();
    isolated.getState().begin(PROMPT_AUDIENCE.UPGRADER);
    stageOpinion(OPINION.LIKE);
    const pass = sendNow();
    stageOpinion(OPINION.OK);
    void sendNow();
    answerFirst(503);
    await pass;

    expect(sentRevisions()).toEqual([1]);
    expect(queue()).toMatchObject([{ revision: 2 }]);

    await sendNow();
    expect(sentRevisions()).toEqual([1, 2]);
  });

  it("starts no request for what a reset took out of the queue", async () => {
    const answerFirst = holdFirst();
    answerIn(isolated);
    answerIn(isolated, OPINION.OK);
    const pass = sendNow();
    isolated.getState().reset();
    answerFirst(200);
    await pass;

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends only real messages by itself in a released build", async () => {
    accept();
    answerIn(isolated);
    isolated.getState().rehearse();
    answerIn(isolated, OPINION.OK);
    const dev = __DEV__;
    Object.assign(globalThis, { __DEV__: false });
    try {
      await sendByItself();
    } finally {
      Object.assign(globalThis, { __DEV__: dev });
    }
    expect(queue().map(({ answers }) => answers.opinion)).toEqual([OPINION.OK]);
  });
});

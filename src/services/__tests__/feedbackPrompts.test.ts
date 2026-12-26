import { OPINION, PROMPT_AUDIENCE, type Opinion } from "@/constants/FeedbackPrompts";
import { sendQueuedPrompts, sendQueuedPromptsNow } from "@/services/feedbackPrompts";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { chooseOpinion, NO_ANSWERS } from "@/utils/feedbackQuestions";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
const FACTS = { platform: "ios", store: "app_store", osMajor: "27", appVersion: "3.0.1" };
jest.mock("@/services/surveyFacts", () => ({ readSurveyFacts: () => FACTS }));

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
    expect(init.headers["User-Agent"]).toBe("Nedaa");
    expect(JSON.parse(init.body)).toEqual({
      survey: "app-experience",
      type: "response",
      key: expect.any(String),
      revision: 1,
      cameFrom: "upgrade",
      facts: FACTS,
      answers: [{ question: "opinion", choices: ["like"] }],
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

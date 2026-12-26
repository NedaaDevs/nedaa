// Plays, Mushaf downloads and declined questions are counted only after the line about counting
// was shown.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  CAME_FROM,
  PROMPT_AUDIENCE,
  PROMPT_TAP,
  SURVEY_ID,
  SURVEY_TYPE,
} from "@/constants/FeedbackPrompts";
import { PlatformType } from "@/enums/app";
import { MushafVersion } from "@/enums/quran";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";

const API = "https://api.example";
const realDev = __DEV__;
const realApi = process.env.EXPO_PUBLIC_API_URL;
const realFetch = global.fetch;
const sent = jest.fn(() => Promise.resolve(new Response()));

// The services read the API address as they load, and dev builds never send.
const mockCreate = jest.fn(async (..._: unknown[]) => {});
jest.mock("@/api/surveys.api", () => ({
  postSurvey: (...args: unknown[]) => mockCreate(...args),
}));
const mockPlatform = PlatformType.IOS;
jest.mock("@/services/surveyFacts", () => ({ surveyPlatform: () => mockPlatform }));
let mockRehearsing = false;
jest.mock("@/stores/feedbackPrompts", () => ({
  useFeedbackPromptsStore: { getState: () => ({ rehearsing: mockRehearsing }) },
}));

const counters = () => {
  process.env.EXPO_PUBLIC_API_URL = API;
  let loaded: (() => void)[] = [];
  jest.isolateModules(() => {
    jest.doMock("@/stores/preferences", () => ({ usePreferencesStore }));
    jest.doMock("@/stores/quranReader", () => ({ useQuranReaderStore }));
    const { trackPlay } = jest.requireActual("@/services/quran-audio/playStats");
    const { trackDownload } = jest.requireActual("@/services/quran-download-stats");
    const { trackDecline } = jest.requireActual("@/services/feedbackPromptStats");
    loaded = [
      () => trackPlay("reciter"),
      () => trackDownload(MushafVersion.V2),
      () => trackDecline(PROMPT_TAP.NOT_NOW, PROMPT_AUDIENCE.UPGRADER),
    ];
  });
  // Expo puts its own fetch in place as the services load.
  global.fetch = sent;
  return loaded;
};
const countAll = () => counters().forEach((count) => count());
const urls = () => jest.mocked<typeof fetch>(sent).mock.calls.map(([url]) => url);

beforeEach(() => {
  Object.assign(global, { __DEV__: false });
  sent.mockClear();
  mockCreate.mockClear();
  mockRehearsing = false;
  usePreferencesStore.setState({ shareUsageStats: true });
  useQuranReaderStore.setState({ usageNoteSeen: false });
});
afterEach(() => {
  Object.assign(global, { __DEV__: realDev, fetch: realFetch });
  process.env.EXPO_PUBLIC_API_URL = realApi;
});

it("counts no play and no download before the line was shown", () => {
  countAll();

  expect(sent).not.toHaveBeenCalled();
  expect(mockCreate).not.toHaveBeenCalled();
});

it("counts both once it was shown", () => {
  useQuranReaderStore.getState().seeUsageNote();
  countAll();

  expect(urls()).toEqual([`${API}/quran/plays`, `${API}/quran/downloads`]);
});

it("counts the same recitation played again after the line was shown", () => {
  const [play] = counters();
  play();
  useQuranReaderStore.getState().seeUsageNote();
  play();

  expect(urls()).toEqual([`${API}/quran/plays`]);
});

it("counts nothing for a person who turned counting off", () => {
  useQuranReaderStore.getState().seeUsageNote();
  usePreferencesStore.setState({ shareUsageStats: false });
  countAll();

  expect(sent).not.toHaveBeenCalled();
  expect(mockCreate).not.toHaveBeenCalled();
});

it("counts a declined question, with nothing about the phone or the person", () => {
  useQuranReaderStore.getState().seeUsageNote();
  countAll();

  expect(mockCreate).toHaveBeenCalledTimes(1);
  expect(mockCreate.mock.calls[0]).toEqual([
    {
      survey: SURVEY_ID,
      type: SURVEY_TYPE.DECLINE,
      platform: PlatformType.IOS,
      cameFrom: CAME_FROM[PROMPT_AUDIENCE.UPGRADER],
      tap: PROMPT_TAP.NOT_NOW,
    },
  ]);
});

it("counts no decline made while trying the questions out", () => {
  useQuranReaderStore.getState().seeUsageNote();
  mockRehearsing = true;
  countAll();

  expect(mockCreate).not.toHaveBeenCalled();
});

it("drops a decline that fails to send", async () => {
  useQuranReaderStore.getState().seeUsageNote();
  mockCreate.mockRejectedValueOnce(new Error("offline"));
  expect(countAll).not.toThrow();
  await Promise.resolve();
  expect(mockCreate).toHaveBeenCalledTimes(1);
});

// The list under the switch names one thing per counter.
it("knows every counter there is", () => {
  const services = join(process.cwd(), "src/services");
  const counting = readdirSync(services, { recursive: true })
    .map(String)
    .filter((file) => /\.tsx?$/.test(file) && !file.includes("__tests__"))
    .filter((file) => readFileSync(join(services, file), "utf8").includes("mayCountUsage()"));
  expect(counting.sort()).toEqual([
    "feedbackPromptStats.ts",
    "quran-audio/playStats.ts",
    "quran-download-stats.ts",
  ]);
});

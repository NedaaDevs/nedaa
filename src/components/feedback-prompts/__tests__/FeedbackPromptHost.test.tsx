import { act } from "@testing-library/react-native";

import { FeedbackPromptHost } from "@/components/feedback-prompts/FeedbackPromptHost";
import { PRAYER_ID } from "@/constants/Prayer";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  INVITE_SETTLE_MS,
  PROMPT_STATE,
  RATING_MOMENT,
  RATING_MOMENT_FRESH_MS,
} from "@/constants/FeedbackPrompts";
import {
  FIRST_VERSION_ORIGIN,
  RECORDING_SINCE_MAJOR,
  type FirstVersionOrigin,
} from "@/constants/FirstVersion";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { AlertLaunchContext } from "@/contexts/AlertLaunchContext";
import { useAppStore } from "@/stores/app";
import { useDebugModeStore } from "@/stores/debugMode";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { noteRatingMoment, useRatingMomentStore } from "@/stores/ratingMoment";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { readRoutes } from "@/test-helpers/routeTree";
import { renderWithTheme } from "@/test-helpers/theme";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { onForeground } from "@/utils/appForeground";

let mockPathname = "/";
let mockWhatsNew = false;
let mockOffline = false;
let mockCrash = false;
const mockPush = jest.fn();
const mockPromptReview = jest.fn();
const mockSend = jest.fn(async () => {});
type History = { origin: FirstVersionOrigin; startMajor: number | null; since: string | null };
let mockHistory: History | null = null;

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  usePathname: () => mockPathname,
}));
jest.mock("@/components/ui/actionsheet/cover", () => ({ useAppCovered: () => false }));
jest.mock("@/hooks/useWhatsNew", () => ({ useWhatsNew: () => ({ shouldPresent: mockWhatsNew }) }));
jest.mock("@/services/feedbackPrompts", () => ({ sendQueuedPrompts: () => mockSend() }));
jest.mock("@/services/firstVersion", () => ({ getMajorHistory: () => mockHistory }));
jest.mock("@/utils/crashHandler", () => ({
  readPendingReport: () => (mockCrash ? {} : null),
  isPendingReportActionable: () => true,
}));
jest.mock("@/utils/network", () => ({ readOffline: async () => mockOffline }));
jest.mock("@/utils/reviewPrompt", () => ({
  getLastRatingAskedAt: () => null,
  promptReviewIfEligible: (...args: unknown[]) => mockPromptReview(...args),
}));
jest.mock("@/utils/appForeground", () => ({
  onForeground: jest.fn(() => ({ remove: jest.fn() })),
  waitWhileActive: (ms: number) => new Promise((resolve) => setTimeout(() => resolve(true), ms)),
}));
jest.mock("@/stores/athkar", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return { useAthkarStore: create(() => ({ playerState: "idle" })) };
});
jest.mock("@/stores/quranAudio", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return { useQuranAudioStore: create(() => ({ playerState: "idle" })) };
});
jest.mock("@/stores/prayerTimes", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return { usePrayerTimesStore: create(() => ({})) };
});
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));

const CALM = new Date(riyadhAt("08:30"));
const DAY_MS = 24 * 60 * 60 * 1000;
const FOUR_DAYS = ["2026-9-1", "2026-9-2", "2026-9-3", "2026-9-4"];
const upgraded: History = {
  origin: FIRST_VERSION_ORIGIN.UPGRADE,
  startMajor: RECORDING_SINCE_MAJOR - 1,
  since: new Date(CALM.getTime() - 8 * DAY_MS).toISOString(),
};
const installed: History = {
  ...upgraded,
  origin: FIRST_VERSION_ORIGIN.NEW_INSTALL,
  startMajor: RECORDING_SINCE_MAJOR,
};

/** Every Quran screen on disk, so a new one is held to the rule too. */
const QURAN_PATHS = readRoutes()
  .map(({ routePath }) => routePath.replace(/\[[^\]]+\]/g, "1"))
  .filter((path) => path.startsWith("/quran"));

const host = (alertLaunch = false) => (
  <AlertLaunchContext value={alertLaunch}>
    <FeedbackPromptHost />
  </AlertLaunchContext>
);
const settle = () => act(() => jest.advanceTimersByTimeAsync(INVITE_SETTLE_MS + 100));
const open = async (node = host()) => {
  const view = await renderWithTheme(node);
  await settle();
  return view;
};
const store = () => useFeedbackPromptsStore.getState();
/** The answer the rating rules get when they look again. */
const mayAsk = () => (mockPromptReview.mock.lastCall?.[1] as () => boolean)();

beforeEach(async () => {
  jest.useFakeTimers({ now: CALM });
  jest.clearAllMocks();
  jest.mocked(onForeground).mockReturnValue({ remove: jest.fn() });
  resetMemoryKv();
  mockPathname = "/";
  mockWhatsNew = mockOffline = mockCrash = false;
  mockHistory = upgraded;
  useDebugModeStore.setState({ isEnabled: true });
  useAppStore.setState({
    hasHydrated: true,
    isFirstRun: false,
    upgradePath: UPGRADE_PATH_STATE.DONE,
    upgradeShownThisLaunch: false,
  });
  useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.IDLE });
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: RIYADH_DAY,
    tomorrowTimings: null,
  });
  store().reset();
  useFeedbackPromptsStore.setState({ openedDates: FOUR_DAYS });
  useRatingMomentStore.setState({ pending: null });
});
afterEach(() => jest.useRealTimers());

describe("the gate", () => {
  it("counts, saves, sends and opens nothing while it is off", async () => {
    useDebugModeStore.setState({ isEnabled: false });
    memoryKv.clear();
    await open();
    noteRatingMoment({ moment: RATING_MOMENT.ATHKAR, leaving: null });
    await settle();

    expect(memoryKv.size).toBe(0);
    expect(store().openedDates).toEqual(FOUR_DAYS);
    expect(store().lastOpenedDay).toBeNull();
    expect(useRatingMomentStore.getState().pending).toBeNull();
    expect(onForeground).not.toHaveBeenCalled();
    for (const call of [mockPush, mockSend, mockPromptReview]) expect(call).not.toHaveBeenCalled();
  });
});

describe("the upgrade page", () => {
  it("opens on Today for someone who upgraded and settled in", async () => {
    await open();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: BACK_DESTINATION.FEEDBACK_QUESTIONS.href,
      params: { start: "invite" },
    });
    expect(store().invite).toBe(PROMPT_STATE.CARD);
  });

  it("opens once only", async () => {
    const view = await open();
    await view.unmount();
    await open();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => void]>([
    ["a new install", () => (mockHistory = installed)],
    [
      "an unknown start",
      () => (mockHistory = { ...upgraded, origin: "unknown", startMajor: null }),
    ],
    ["no record", () => (mockHistory = null)],
    [
      "six days on this major",
      () =>
        (mockHistory = { ...upgraded, since: new Date(CALM.getTime() - 6 * DAY_MS).toISOString() }),
    ],
    [
      "two opened days",
      () => useFeedbackPromptsStore.setState({ openedDates: FOUR_DAYS.slice(2) }),
    ],
    ["no connection", () => (mockOffline = true)],
    ["a What's New sheet due", () => (mockWhatsNew = true)],
    ["a crash report to offer", () => (mockCrash = true)],
    ["15 minutes before a prayer", () => jest.setSystemTime(new Date(riyadhAt("11:40")))],
    ["30 minutes after a prayer", () => jest.setSystemTime(new Date(riyadhAt("12:20")))],
    ["no prayer times", () => usePrayerTimesStore.setState({ todayTimings: null })],
    [
      "a recitation playing",
      () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING }),
    ],
    ["another tab", () => (mockPathname = "/athkar")],
  ])("waits on %s", async (_, given) => {
    given();
    await open();
    expect(mockPush).not.toHaveBeenCalled();
    expect(store().invite).toBe(PROMPT_STATE.WAITING);
  });

  it("waits on a launch from an alert or alarm", async () => {
    await open(host(true));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("stays closed when the person moves on before it opens", async () => {
    const view = await renderWithTheme(host());
    mockPathname = "/quran";
    await view.rerender(host());
    await settle();
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe("the Quran", () => {
  it("knows the reader's own route", () => expect(QURAN_PATHS).toContain("/quran"));

  it.each(QURAN_PATHS)("never meets a prompt or a rating ask on %s", async (path) => {
    mockPathname = path;
    await open();
    await act(async () => noteRatingMoment({ moment: RATING_MOMENT.ATHKAR, leaving: "/athkar" }));

    expect(mockPush).not.toHaveBeenCalled();
    expect(mayAsk()).toBe(false);
  });

  it("holds a rating ask back while a recitation plays", async () => {
    mockHistory = installed;
    await open();
    await act(async () => noteRatingMoment({ moment: RATING_MOMENT.ATHKAR, leaving: "/athkar" }));
    expect(mayAsk()).toBe(true);
    await act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING }));
    expect(mayAsk()).toBe(false);
  });
});

describe("the rating moments", () => {
  beforeEach(() => (mockHistory = installed));

  it("waits until the finished screen is left", async () => {
    mockPathname = "/athkar-focus";
    const view = await open();
    await act(async () =>
      noteRatingMoment({ moment: RATING_MOMENT.ATHKAR, leaving: "/athkar-focus" })
    );
    expect(mockPromptReview).not.toHaveBeenCalled();

    mockPathname = "/athkar";
    await view.rerender(host());
    expect(mockPromptReview).toHaveBeenCalledWith(RATING_MOMENT.ATHKAR, expect.any(Function));
  });

  it("drops a moment whose screen stayed, when it is left later", async () => {
    mockPathname = "/athkar";
    const view = await open();
    await act(async () => noteRatingMoment({ moment: RATING_MOMENT.ATHKAR, leaving: "/athkar" }));
    await act(() => jest.advanceTimersByTimeAsync(RATING_MOMENT_FRESH_MS + 1));
    mockPathname = "/settings";
    await view.rerender(host());
    expect(mockPromptReview).not.toHaveBeenCalled();
    expect(useRatingMomentStore.getState().pending).toBeNull();
  });

  it.each([
    [19_000, 0],
    [21_000, 1],
  ])("back on Today after %i ms in the app asks %i times", async (inApp, times) => {
    const view = await open();
    mockPathname = "/settings";
    await view.rerender(host());
    await act(() => jest.advanceTimersByTimeAsync(inApp - INVITE_SETTLE_MS - 100));
    mockPathname = "/";
    await view.rerender(host());
    expect(mockPromptReview).toHaveBeenCalledTimes(times);
  });

  it("does not follow the questions with a rating ask", async () => {
    const view = await open();
    mockPathname = BACK_DESTINATION.FEEDBACK_QUESTIONS.href;
    await view.rerender(host());
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    mockPathname = "/";
    await view.rerender(host());
    expect(mockPromptReview).not.toHaveBeenCalled();
  });

  it("keeps off a prayer", async () => {
    await open();
    await act(async () => noteRatingMoment({ moment: RATING_MOMENT.UMRAH, leaving: null }));
    jest.setSystemTime(new Date(RIYADH_DAY.timings[PRAYER_ID.DHUHR]));
    expect(mayAsk()).toBe(false);
  });
});

describe("the new-user card", () => {
  it("comes due once a new user has settled in, with no day used yet", async () => {
    mockHistory = installed;
    await open();
    expect(store().more).toBe(PROMPT_STATE.CARD);
    expect(store().moreShownDays).toEqual([]);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("is not for someone who upgraded", async () => {
    await open();
    expect(store().more).toBe(PROMPT_STATE.WAITING);
  });
});

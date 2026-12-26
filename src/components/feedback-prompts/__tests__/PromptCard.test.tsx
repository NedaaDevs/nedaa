import { act, screen, userEvent } from "@testing-library/react-native";

import { PromptCard } from "@/components/feedback-prompts/PromptCard";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  MORE_CARD_MAX_DAYS,
  PROMPT_AUDIENCE,
  PROMPT_ENTRY,
  PROMPT_STATE,
  PROMPT_TAP,
} from "@/constants/FeedbackPrompts";
import i18n from "@/localization/i18n";
import { useDebugModeStore } from "@/stores/debugMode";
import { trackDecline } from "@/services/feedbackPromptStats";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { localDay } from "@/utils/feedbackPromptRules";
import { getLastRatingAskedAt } from "@/utils/reviewPrompt";

const mockPush = jest.fn();
let mockFocused = true;
jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useIsFocused: () => mockFocused,
}));
jest.mock("@/utils/reviewPrompt", () => ({ getLastRatingAskedAt: jest.fn(() => null) }));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/services/feedbackPromptStats", () => ({ trackDecline: jest.fn() }));
jest.mock("@/stores/quranAudio", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return { useQuranAudioStore: create(() => ({ playerState: "idle" })) };
});
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));

const TODAY = localDay(new Date());
const t = i18n.t.bind(i18n);
const store = () => useFeedbackPromptsStore.getState();
const buttons = () => screen.queryAllByRole("button");
const close = () => screen.getByRole("button", { name: t("feedbackPrompts.card.close") });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getLastRatingAskedAt).mockReturnValue(null);
  mockFocused = true;
  useDebugModeStore.setState({ isEnabled: true });
  store().reset();
  useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.IDLE });
});

it("steps aside while a recitation plays", async () => {
  store().presentInvite();
  useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING });
  await renderWithTheme(<PromptCard />);
  expect(buttons()).toHaveLength(0);
});

it("draws nothing before a prompt is due", async () => {
  await renderWithTheme(<PromptCard />);
  expect(buttons()).toHaveLength(0);
});

it("draws nothing while the gate is off", async () => {
  store().presentInvite();
  useDebugModeStore.setState({ isEnabled: false });
  await renderWithTheme(<PromptCard />);
  expect(buttons()).toHaveLength(0);
});

it("opens the questions from the upgrade card", async () => {
  store().presentInvite();
  await renderWithTheme(<PromptCard />);
  await userEvent.press(buttons()[0]);
  expect(mockPush).toHaveBeenCalledWith({
    pathname: BACK_DESTINATION.FEEDBACK_QUESTIONS.href,
    params: { start: PROMPT_ENTRY.QUESTIONS },
  });
  expect(store().draft?.audience).toBe(PROMPT_AUDIENCE.UPGRADER);
});

it("closes for good, and counts it", async () => {
  store().presentInvite();
  await renderWithTheme(<PromptCard />);
  expect(controlProblems()).toEqual([]);
  await userEvent.press(close());
  expect(buttons()).toHaveLength(0);
  expect(store().invite).toBe(PROMPT_STATE.CLOSED);
  expect(trackDecline).toHaveBeenCalledWith(PROMPT_TAP.CARD_CLOSED, PROMPT_AUDIENCE.UPGRADER);
  expect(store().queue).toEqual([]);
});

it("does not count closing the new-user card, which never said it would", async () => {
  store().presentMore();
  store().countDay(TODAY);
  await renderWithTheme(<PromptCard />);
  await userEvent.press(close());
  expect(store().more).toBe(PROMPT_STATE.CLOSED);
  expect(trackDecline).not.toHaveBeenCalled();
});

it("opens the last two questions from the new-user card", async () => {
  store().presentMore();
  store().countDay(TODAY);
  await renderWithTheme(<PromptCard />);
  await userEvent.press(buttons()[0]);
  expect(mockPush).toHaveBeenCalledWith(
    expect.objectContaining({ params: { start: PROMPT_ENTRY.MORE } })
  );
});

describe("the new-user card's days", () => {
  const PAST = Array.from({ length: MORE_CARD_MAX_DAYS }, (_, i) => `2020-1-${i + 1}`);
  beforeEach(() => {
    store().presentMore();
    store().countDay(TODAY);
  });

  it("uses today up once it shows", async () => {
    await renderWithTheme(<PromptCard />);
    expect(buttons()).toHaveLength(2);
    expect(store().moreShownDays).toEqual([TODAY]);
  });

  it("uses none while another screen is in front, then today on arrival", async () => {
    mockFocused = false;
    const view = await renderWithTheme(<PromptCard />);
    expect(store().moreShownDays).toEqual([]);

    mockFocused = true;
    await view.rerender(<PromptCard />);
    expect(store().moreShownDays).toEqual([TODAY]);
  });

  it("uses none while a recitation keeps it away", async () => {
    useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.PLAYING });
    await renderWithTheme(<PromptCard />);
    expect(store().moreShownDays).toEqual([]);

    await act(async () => useQuranAudioStore.setState({ playerState: QURAN_PLAYER_STATE.IDLE }));
    expect(store().moreShownDays).toEqual([TODAY]);
  });

  it("uses none under the upgrade card", async () => {
    store().presentInvite();
    await renderWithTheme(<PromptCard />);
    expect(store().moreShownDays).toEqual([]);
  });

  it("waits for the opening to be counted", async () => {
    useFeedbackPromptsStore.setState({ lastOpenedDay: PAST[0] });
    await renderWithTheme(<PromptCard />);
    expect(store().moreShownDays).toEqual([]);

    await act(async () => store().countDay(TODAY));
    expect(store().moreShownDays).toEqual([TODAY]);
  });

  it("keeps off a rating day", async () => {
    jest.mocked(getLastRatingAskedAt).mockReturnValue(Date.now());
    await renderWithTheme(<PromptCard />);
    expect(buttons()).toHaveLength(0);
  });

  it("stays away once its days are used up", async () => {
    useFeedbackPromptsStore.setState({ moreShownDays: PAST });
    await renderWithTheme(<PromptCard />);
    expect(buttons()).toHaveLength(0);
    expect(store().moreShownDays).toEqual(PAST);
  });
});

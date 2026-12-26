import { screen, userEvent } from "@testing-library/react-native";

import { PromptCard } from "@/components/feedback-prompts/PromptCard";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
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

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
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

const t = i18n.t.bind(i18n);
const store = () => useFeedbackPromptsStore.getState();
const buttons = () => screen.queryAllByRole("button");
const close = () => screen.getByRole("button", { name: t("feedbackPrompts.card.close") });

beforeEach(() => {
  jest.clearAllMocks();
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
  store().countDay("2026-1-1");
  store().noteMoreShown("2026-1-1");
  await renderWithTheme(<PromptCard />);
  await userEvent.press(close());
  expect(store().more).toBe(PROMPT_STATE.CLOSED);
  expect(trackDecline).not.toHaveBeenCalled();
});

it("shows the new-user card on its own days only", async () => {
  store().presentMore();
  store().countDay("2026-1-1");
  const view = await renderWithTheme(<PromptCard />);
  expect(buttons()).toHaveLength(0);
  store().noteMoreShown("2026-1-1");
  await view.rerender(<PromptCard />);
  await userEvent.press(buttons()[0]);
  expect(mockPush).toHaveBeenCalledWith(
    expect.objectContaining({ params: { start: PROMPT_ENTRY.MORE } })
  );
});

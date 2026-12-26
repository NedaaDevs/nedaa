// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screens must bind to the mock below, not to its empty one.
import FeedbackQuestionsScreen from "@/app/feedback-questions";
import FeedbackPromptsDebugScreen from "@/app/settings/feedback-prompts-debug";
import { Text } from "react-native";
import { usePathname } from "expo-router";
import { userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { SESSION_DONE_PART } from "@/components/athkar/session/SessionDone";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { DEBUG_SCREEN } from "@/constants/DebugScreens";
import { OPINION, PROMPT_AUDIENCE, PROMPT_ENTRY, PROMPT_STATE } from "@/constants/FeedbackPrompts";
import { RATING_RESULT } from "@/constants/ReviewPrompt";
import i18n from "@/localization/i18n";
import { useDebugModeStore } from "@/stores/debugMode";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { ThemeProvider } from "@/test-helpers/theme";
import { chooseOpinion, NO_ANSWERS } from "@/utils/feedbackQuestions";
import { askStoreForRating, forgetRatingAsks } from "@/utils/reviewPrompt";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useAthkarNextLine", () => ({ useAthkarNextLine: () => "Next period line" }));
jest.mock("@/services/feedbackPrompts", () => ({
  sendQueuedPrompts: jest.fn(async () => {}),
  sendQueuedPromptsNow: jest.fn(async () => {}),
}));
jest.mock("@/utils/reviewPrompt", () => ({
  askStoreForRating: jest.fn(),
  forgetRatingAsks: jest.fn(),
}));

const t = i18n.t.bind(i18n);
const store = () => useFeedbackPromptsStore.getState();
const press = (name: string) => userEvent.press(screen.getByRole("button", { name }));

const Today = () => <Text>{`today ${usePathname()}`}</Text>;

const renderAt = (initialUrl: string) =>
  renderRouter(
    {
      [BACK_DESTINATION.HOME.route]: Today,
      [BACK_DESTINATION.FEEDBACK_QUESTIONS.route]: FeedbackQuestionsScreen,
      [DEBUG_SCREEN.FEEDBACK_PROMPTS.route]: FeedbackPromptsDebugScreen,
    },
    { initialUrl, wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider> }
  );
const questionsAt = (start: string) => `${BACK_DESTINATION.FEEDBACK_QUESTIONS.href}?start=${start}`;
const renderDebug = () => renderAt(DEBUG_SCREEN.FEEDBACK_PROMPTS.href);

beforeEach(() => {
  jest.clearAllMocks();
  useDebugModeStore.setState({ isEnabled: true });
  store().reset();
});

describe("the questions route", () => {
  it.each([
    ["the gate is off", false, PROMPT_ENTRY.INVITE],
    ["the link names no entry", true, "nowhere"],
  ])("leads to Today when %s", async (_, isEnabled, start) => {
    useDebugModeStore.setState({ isEnabled });
    await renderAt(questionsAt(start));
    expect(screen.getByText("today /")).toBeOnTheScreen();
  });

  it.each([
    [PROMPT_ENTRY.QUESTIONS, null],
    [PROMPT_ENTRY.MORE, null],
    [PROMPT_ENTRY.MORE, PROMPT_AUDIENCE.UPGRADER],
  ])("leads to Today from %s when the answers begun are for %s", async (entry, begun) => {
    if (begun !== null) store().begin(begun);
    await renderAt(questionsAt(entry));
    expect(screen.getByText("today /")).toBeOnTheScreen();
  });

  it.each([
    [PROMPT_ENTRY.QUESTIONS, PROMPT_AUDIENCE.UPGRADER, "feedbackPrompts.opinion.title"],
    [PROMPT_ENTRY.MORE, PROMPT_AUDIENCE.NEW_USER, "feedbackPrompts.wish.title"],
  ] as const)("asks from %s once answers are begun", async (entry, audience, title) => {
    store().begin(audience);
    await renderAt(questionsAt(entry));
    expect(screen.getByRole("header", { name: new RegExp(`^${t(title)}`) })).toBeOnTheScreen();
    expect(store().draft?.audience).toBe(audience);
  });
});

describe("the debug screen", () => {
  it("leads to Today while debug mode is off", async () => {
    useDebugModeStore.setState({ isEnabled: false });
    await renderDebug();
    expect(screen.getByText("today /")).toBeOnTheScreen();
  });

  it("opens the upgrade page, holding back what is made there", async () => {
    await renderDebug();
    await press("Show the upgrade page");
    expect(screen.getByText(t("feedbackPrompts.invite.title"))).toBeOnTheScreen();
    expect(store().rehearsing).toBe(true);
  });

  it("puts each card on Today", async () => {
    await renderDebug();
    await press("Show the upgrade card on Today");
    expect(store().invite).toBe(PROMPT_STATE.CARD);
    expect(screen.getByText("today /")).toBeOnTheScreen();
  });

  it("shows the new-user card in place of the upgrade one", async () => {
    store().presentInvite();
    await renderDebug();
    await press("Show the new-user card on Today");
    expect(store()).toMatchObject({ invite: PROMPT_STATE.CLOSED, more: PROMPT_STATE.CARD });
    expect(store().moreShownDays).toEqual([store().lastOpenedDay]);
  });

  it.each([
    ["Run the questions: I like it", OPINION.LIKE],
    ["Run the questions: It's OK", OPINION.OK],
    ["Run the questions: I don't like it", OPINION.DISLIKE],
  ])("%s starts with that opinion chosen", async (label, opinion) => {
    await renderDebug();
    await press(label);
    expect(
      screen.getByRole("radio", { name: t(`feedbackPrompts.opinion.${opinion}`) })
    ).toBeSelected();
  });

  it.each([
    [RATING_RESULT.ASKED, /may still show nothing/],
    [RATING_RESULT.UNAVAILABLE, /nothing shows/],
  ])("says what a rating ask that is %s means", async (result, said) => {
    jest.mocked(askStoreForRating).mockResolvedValue(result);
    await renderDebug();
    await press("Ask the store for its rating dialog");
    expect(screen.getByText(said)).toBeOnTheScreen();
  });

  it("opens the completion page, and comes back on Done", async () => {
    await renderDebug();
    await press("Athkar complete: morning");
    expect(screen.getByTestId(SESSION_DONE_PART.PAGE)).toBeOnTheScreen();
    expect(screen.getByText("Next period line")).toBeOnTheScreen();
    await press(t("feedback.success.done"));
    expect(screen.queryByTestId(SESSION_DONE_PART.PAGE)).toBeNull();
  });

  it("clears everything the prompts saved", async () => {
    store().rehearse();
    store().presentInvite();
    store().begin(PROMPT_AUDIENCE.UPGRADER);
    store().answer(chooseOpinion(NO_ANSWERS, OPINION.LIKE));
    store().finish(true);
    await renderDebug();
    await press("Reset all prompt state");
    expect(store()).toMatchObject({ invite: PROMPT_STATE.WAITING, queue: [], rehearsing: false });
    expect(forgetRatingAsks).toHaveBeenCalledTimes(1);
  });
});

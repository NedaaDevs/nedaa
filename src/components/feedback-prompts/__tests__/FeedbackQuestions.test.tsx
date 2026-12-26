import { act, screen, userEvent } from "@testing-library/react-native";
import { getTokenValue } from "tamagui";

import { FeedbackQuestions } from "@/components/feedback-prompts/FeedbackQuestions";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  HEARD_FROM,
  OPINION,
  PROMPT_AUDIENCE,
  PROMPT_ENTRY,
  PROMPT_STATE,
  PROMPT_TAP,
} from "@/constants/FeedbackPrompts";
import { STEP_LOCK_MS } from "@/constants/Onboarding";
import { useScreenReader } from "@/hooks/useScreenReader";
import i18n from "@/localization/i18n";
import { trackDecline } from "@/services/feedbackPromptStats";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";
import { androidBack } from "@/test-helpers/backHandler";
import { escapeForRegExp } from "@/test-helpers/routeTree";
import { renderWithTheme } from "@/test-helpers/theme";
import { Report } from "@/types/feedback";

const mockBack = jest.fn();
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  router: {
    canGoBack: () => true,
    back: () => mockBack(),
    replace: (...args: unknown[]) => mockReplace(...args),
  },
}));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/services/feedbackPromptStats", () => ({ trackDecline: jest.fn() }));
jest.mock("@/services/feedbackPrompts", () => ({ sendQueuedPrompts: jest.fn(async () => {}) }));
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));

const t = i18n.t.bind(i18n);
const store = () => useFeedbackPromptsStore.getState();
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
// A question is read with its place, as "title, 1 of 2".
const heading = (name: string) =>
  screen.getByRole("header", { name: new RegExp(`^${escapeForRegExp(name)}(,|$)`) });
const button = (name: string) => screen.getByRole("button", { name });
/** One tap, past the pause that keeps a double tap off the next step. */
const press = async (node: ReturnType<typeof button>) => {
  await user().press(node);
  await act(() => jest.advanceTimersByTimeAsync(STEP_LOCK_MS + 50));
};
const pick = (name: string, role: "radio" | "checkbox" = "radio") =>
  press(screen.getByRole(role, { name }));
const onward = () => press(button(t("onboarding.continue")));
const skip = () => press(button(t("onboarding.skip")));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useScreenReader).mockReturnValue(false);
  store().reset();
  usePreferencesStore.setState({ shareUsageStats: true });
  useQuranReaderStore.setState({ usageNoteSeen: true });
  store().presentInvite();
});
afterEach(() => jest.useRealTimers());

/** Every button on the page says the words it shows. */
const expectButtonsNamed = (names: readonly string[]) =>
  expect(screen.getAllByRole("button").map((node) => node.props.accessibilityLabel)).toEqual(names);

const startInvite = async () => {
  const view = await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.INVITE} />);
  await press(button(t("feedbackPrompts.invite.start")));
  return view;
};

describe("the invitation", () => {
  it("offers two buttons, and says who the answers go to", async () => {
    await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.INVITE} />);
    expect(screen.getByRole("header")).toHaveTextContent(t("feedbackPrompts.invite.title"));
    expect(screen.getByText(t("feedbackPrompts.invite.body"))).toBeOnTheScreen();
    expectButtonsNamed([t("feedbackPrompts.invite.start"), t("common.notNow")]);
    expect(screen.getByText(t("feedbackPrompts.invite.note"))).toBeOnTheScreen();
  });

  it("speaks of answers alone to someone whose Not now is not counted", async () => {
    usePreferencesStore.setState({ shareUsageStats: false });
    await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.INVITE} />);
    expect(screen.getByText(t("feedbackPrompts.invite.noteAnswers"))).toBeOnTheScreen();
    expect(screen.queryByText(t("feedbackPrompts.invite.note"))).toBeNull();
  });

  it("leaves the side insets to the sky around it", async () => {
    const SIDE = 44;
    const insets = jest
      .spyOn(jest.requireMock("react-native-safe-area-context"), "useSafeAreaInsets")
      .mockReturnValue({ top: 0, right: SIDE, bottom: 0, left: SIDE });
    const view = await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.INVITE} />);
    const tree = JSON.stringify(view.toJSON());
    insets.mockRestore();
    expect(tree.includes(`"paddingStart":${SIDE}`)).toBe(false);
    expect(tree.includes(`"paddingEnd":${SIDE}`)).toBe(false);
  });

  it("leaves the card on Not now, and counts it", async () => {
    const view = await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.INVITE} />);
    await press(button(t("common.notNow")));
    await view.unmount();

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(store().invite).toBe(PROMPT_STATE.CARD);
    expect(jest.mocked(trackDecline).mock.calls).toEqual([
      [PROMPT_TAP.NOT_NOW, PROMPT_AUDIENCE.UPGRADER],
    ]);
    expect(store().queue).toEqual([]);
  });

  it("counts and leaves once for a double tap on Not now", async () => {
    await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.INVITE} />);
    const notNow = button(t("common.notNow"));
    await press(notNow);
    await press(notNow);
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(trackDecline).toHaveBeenCalledTimes(1);
  });

  it("takes Android's back as Not now", async () => {
    const back = androidBack();
    await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.INVITE} />);
    await back();
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(trackDecline).toHaveBeenCalledTimes(1);
  });
});

describe("the questions", () => {
  it.each([
    ["feedbackPrompts.opinion.like", "feedbackPrompts.reason.title.like"],
    ["feedbackPrompts.opinion.ok", "feedbackPrompts.reason.title.ok"],
    ["feedbackPrompts.opinion.dislike", "feedbackPrompts.reason.title.dislike"],
    ["feedbackPrompts.opinion.previous", "feedbackPrompts.reason.title.dislike"],
  ])("follows %s with its own question at the tap", async (opinion, reason) => {
    await startInvite();
    await pick(t(opinion));
    expect(heading(t(reason))).toBeOnTheScreen();
  });

  it("draws no Continue where a tap moves on, and saves the answer", async () => {
    await startInvite();
    expect(screen.queryByRole("button", { name: t("onboarding.continue") })).toBeNull();
    await pick(t("feedbackPrompts.opinion.ok"));
    expect(store().draft?.answers.opinion).toBe(OPINION.OK);
  });

  it("leaves the move to Continue while a screen reader is on", async () => {
    jest.mocked(useScreenReader).mockReturnValue(true);
    await startInvite();
    await pick(t("feedbackPrompts.opinion.ok"));
    expect(heading(t("feedbackPrompts.opinion.title"))).toBeOnTheScreen();
    await onward();
    expect(heading(t("feedbackPrompts.reason.title.ok"))).toBeOnTheScreen();
  });

  it("takes a typed reason with no choice beside it", async () => {
    await startInvite();
    await pick(t("feedbackPrompts.opinion.dislike"));
    expect(button(t("onboarding.continue"))).toBeDisabled();
    await user().type(screen.getByLabelText(t("feedbackPrompts.textLabel")), "the old list");
    expect(button(t("onboarding.continue"))).toBeEnabled();
    expect(store().draft?.answers.reasonText).toBe("the old list");
  });

  it("goes back one question with the answer kept", async () => {
    const back = androidBack();
    await startInvite();
    await pick(t("feedbackPrompts.opinion.like"));
    await act(() => jest.advanceTimersByTimeAsync(STEP_LOCK_MS));
    await act(async () => void (await back()));
    expect(screen.getByRole("radio", { name: t("feedbackPrompts.opinion.like") })).toBeSelected();
  });

  it("offers the problem form only when something stopped working", async () => {
    await startInvite();
    await pick(t("feedbackPrompts.opinion.dislike"));
    await pick(t("feedbackPrompts.reason.broken"), "checkbox");
    await onward();
    expect(heading(t("feedback.success.title"))).toBeOnTheScreen();

    expectButtonsNamed([
      t("feedback.success.done"),
      t("feedbackPrompts.thanks.report"),
      t("feedbackPrompts.thanks.more"),
    ]);

    await press(button(t("feedbackPrompts.thanks.report")));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: BACK_DESTINATION.SETTINGS_FEEDBACK.href,
      params: { type: Report.BUG },
    });
  });

  it("can be skipped all the way, and then sends nothing", async () => {
    const view = await startInvite();
    await skip();
    expect(screen.queryByRole("button", { name: t("feedbackPrompts.thanks.report") })).toBeNull();
    await press(button(t("feedback.success.done")));
    await view.unmount();
    expect(store().queue).toEqual([]);
    expect(store().invite).toBe(PROMPT_STATE.CLOSED);
  });

  it("queues what was answered when left halfway, as one message", async () => {
    const view = await startInvite();
    await pick(t("feedbackPrompts.opinion.like"));
    await view.unmount();
    expect(store().queue).toHaveLength(1);
    expect(store().invite).toBe(PROMPT_STATE.CLOSED);
  });

  it("queues an answer as its screen is left, before the questions close", async () => {
    await startInvite();
    await pick(t("feedbackPrompts.opinion.like"));
    expect(heading(t("feedbackPrompts.reason.title.like"))).toBeOnTheScreen();
    expect(store().queue).toMatchObject([{ revision: 1, answers: { opinion: OPINION.LIKE } }]);
    expect(store().draft).not.toBeNull();
  });

  it("goes on to two more questions from the thank-you", async () => {
    await startInvite();
    await skip();
    await press(button(t("feedbackPrompts.thanks.more")));
    expect(heading(t("feedbackPrompts.wish.title"))).toBeOnTheScreen();
    await pick(t("feedbackPrompts.wish.watch"), "checkbox");
    await onward();
    expect(heading(t("feedbackPrompts.source.title"))).toBeOnTheScreen();
    await pick(t("feedbackPrompts.source.friend"));
    expect(screen.queryByRole("button", { name: t("feedbackPrompts.thanks.more") })).toBeNull();
  });

  const askSource = async () => {
    await startInvite();
    await skip();
    await press(button(t("feedbackPrompts.thanks.more")));
    await skip();
  };
  const scrolls = (node: ReturnType<typeof button>) => {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.type === "RCTScrollView") return true;
    }
    return false;
  };

  it("keeps not remembering off the list, pinned where nothing scrolls it away", async () => {
    await askSource();
    const forgot = t("feedbackPrompts.source.forgot");
    expect(screen.queryByRole("radio", { name: forgot })).toBeNull();
    expect(scrolls(screen.getByRole("radio", { name: t("feedbackPrompts.source.friend") }))).toBe(
      true
    );
    expect(scrolls(button(forgot))).toBe(false);
    expect(button(forgot)).toHaveStyle({ minHeight: getTokenValue("$target", "size") });
  });

  it.each([false, true])(
    "records not remembering and moves on at the tap, screen reader %s",
    async (reading) => {
      jest.mocked(useScreenReader).mockReturnValue(reading);
      await askSource();
      await press(button(t("feedbackPrompts.source.forgot")));
      expect(store().draft?.answers.source).toBe(HEARD_FROM.FORGOT);
      expect(screen.queryByRole("header", { name: /./ })).toHaveTextContent(
        t("feedback.success.title")
      );
    }
  );

  it("draws no Back on the first question", async () => {
    await startInvite();
    expect(screen.queryByRole("button", { name: t("onboarding.back") })).toBeNull();
    await pick(t("feedbackPrompts.opinion.ok"));
    expect(button(t("onboarding.back"))).toBeOnTheScreen();
  });

  it("starts a new user at the wishes", async () => {
    store().begin(PROMPT_AUDIENCE.NEW_USER);
    await renderWithTheme(<FeedbackQuestions entry={PROMPT_ENTRY.MORE} />);
    expect(heading(t("feedbackPrompts.wish.title"))).toBeOnTheScreen();
  });
});

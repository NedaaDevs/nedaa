import FeedbackScreen from "@/app/settings/feedback";
import { fireEvent, userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { ALARM_ISSUE_LABEL_KEY } from "@/constants/AlarmHub";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  FEEDBACK_AREA,
  FEEDBACK_KIND,
  FEEDBACK_KIND_COPY,
  type FeedbackKind,
} from "@/constants/Feedback";
import { buildLogAttachment, shareLogAttachment, submitFeedback } from "@/services/feedback";
import { useFeedbackDraftStore } from "@/stores/feedbackDraft";
import { resetOffline, setOffline } from "@/test-helpers/offlineMock";
import { ThemeProvider } from "@/test-helpers/theme";
import { Attachment, Report, Tier, type OutgoingAttachment } from "@/types/feedback";
import { ISSUE_CATEGORIES } from "@/utils/alarmReport";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/services/feedback", () => ({
  ...jest.requireActual("@/services/feedback"),
  submitFeedback: jest.fn(),
  buildLogAttachment: jest.fn(),
  shareLogAttachment: jest.fn(),
}));
jest.mock("@/services/reportSections", () => ({
  buildAreaSection: jest.fn(),
}));

const LOG_TEXT = "Raw log text";
const LOG: OutgoingAttachment = {
  kind: Attachment.LOGS,
  mime: "text/plain",
  bytes: 12,
  body: LOG_TEXT,
};
const RECEIPT = { id: "report-1", tier: Tier.BASIC };
const { href, route } = BACK_DESTINATION.SETTINGS_FEEDBACK;
const t = i18n.t.bind(i18n);
const renderFeedback = (initialUrl: string = href) =>
  renderRouter(
    { [route]: () => <FeedbackScreen /> },
    { initialUrl, wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider> }
  );

const button = (key: string) => screen.getByRole("button", { name: t(key) });
const choice = (kind: FeedbackKind) =>
  screen.getByRole("radio", {
    name: t("a11y.join", {
      first: t(FEEDBACK_KIND_COPY[kind].title),
      second: t(FEEDBACK_KIND_COPY[kind].body),
    }),
  });
const details = () => screen.getByLabelText(t("feedback.messageLabel"));
const logSwitch = () =>
  screen.getByRole("switch", { name: new RegExp(t("a11y.feedback.sendLog")) });

beforeEach(() => {
  jest.clearAllMocks();
  resetOffline();
  useAppStore.setState({ locale: AppLocale.EN });
  useFeedbackDraftStore.setState(useFeedbackDraftStore.getInitialState());
  jest.mocked(buildLogAttachment).mockResolvedValue(LOG);
  jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
  jest.mocked(shareLogAttachment).mockResolvedValue(undefined);
});

it("asks for a kind before showing the form and preserves text when changing kinds", async () => {
  await renderFeedback();
  const user = userEvent.setup();

  expect(screen.getAllByRole("radio")).toHaveLength(3);
  expect(screen.queryByLabelText(t("feedback.messageLabel"))).toBeNull();
  expect(screen.queryByRole("button", { name: t("feedback.send") })).toBeNull();

  await user.press(choice(FEEDBACK_KIND.FEATURE));
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  expect(screen.queryByRole("switch")).toBeNull();
  await fireEvent.changeText(details(), "Friday reminder");
  await user.press(button("feedback.kind.change"));
  expect(choice(FEEDBACK_KIND.FEATURE)).toHaveProp(
    "accessibilityState",
    expect.objectContaining({ selected: true })
  );
  await user.press(choice(FEEDBACK_KIND.OTHER));
  expect(details()).toHaveDisplayValue("Friday reminder");
});

it("opens a crash preset as a folded bug and asks about alarms only in that area", async () => {
  await renderFeedback(`${href}?type=${Report.CRASH}&area=${FEEDBACK_AREA.ALARMS}`);
  const user = userEvent.setup();

  expect(screen.getByText(t("feedback.type.bug"))).toBeOnTheScreen();
  expect(logSwitch()).toHaveProp("accessibilityState", expect.objectContaining({ checked: true }));
  expect(screen.getByText(t("feedback.alarmIssue.label"))).toBeOnTheScreen();
  await user.press(
    screen.getByRole("radio", { name: t(ALARM_ISSUE_LABEL_KEY[ISSUE_CATEGORIES[0]]) })
  );
  expect(useFeedbackDraftStore.getState().draft.alarmIssue).toBe(ISSUE_CATEGORIES[0]);
  await user.press(screen.getByRole("button", { name: new RegExp(t("feedback.area.question")) }));
  await user.press(screen.getByRole("radio", { name: t("feedback.area.qibla") }));
  expect(screen.queryByText(t("feedback.alarmIssue.label"))).toBeNull();
  expect(useFeedbackDraftStore.getState().draft.alarmIssue).toBeUndefined();
});

it("shows the raw log in the sheet and sends the same attachment", async () => {
  await renderFeedback(`${href}?type=${Report.BUG}`);
  const user = userEvent.setup();

  expect(logSwitch()).toHaveProp("accessibilityState", expect.objectContaining({ checked: true }));
  expect(screen.queryByText(LOG_TEXT)).toBeNull();
  expect(screen.queryByText(t("report.contents.deviceBody"))).toBeNull();
  await user.press(button("report.seeContents"));
  expect(await screen.findByText(LOG_TEXT)).toBeOnTheScreen();
  expect(screen.getByText(t("report.contents.deviceBody"))).toBeOnTheScreen();
  await user.press(button("common.close"));
  await user.press(button("feedback.send"));

  expect(await screen.findByText(t("feedback.success.bug"))).toBeOnTheScreen();
  expect(submitFeedback).toHaveBeenCalledWith(
    expect.objectContaining({ type: Report.BUG, attachments: [LOG] })
  );
  expect(buildLogAttachment).toHaveBeenCalledTimes(1);
  expect(screen.getByText(t("feedback.success.reference", { id: RECEIPT.id }))).toBeOnTheScreen();
  expect(useFeedbackDraftStore.getState().draft).toEqual(
    useFeedbackDraftStore.getInitialState().draft
  );
});

it.each(Object.values(FEEDBACK_KIND))("requires text for a %s without a log", async (kind) => {
  await renderFeedback(`${href}?type=${kind}`);
  const user = userEvent.setup();
  if (kind === FEEDBACK_KIND.BUG) await user.press(logSwitch());
  await fireEvent.changeText(details(), "   ");
  await user.press(button("feedback.send"));

  expect(screen.getByText(t("feedback.needsText"))).toBeOnTheScreen();
  expect(submitFeedback).not.toHaveBeenCalled();
});

it("keeps text on failure and retries under the same client key", async () => {
  jest.mocked(submitFeedback).mockRejectedValueOnce(new Error("send failed"));
  await renderFeedback(`${href}?type=${Report.FEATURE}`);
  const user = userEvent.setup();
  await fireEvent.changeText(details(), "A Friday reminder");
  await fireEvent.changeText(
    screen.getByLabelText(t("feedback.reply.label")),
    "reader@example.com"
  );

  await user.press(button("feedback.send"));
  expect(await screen.findByText(t("feedback.sendFailed"))).toBeOnTheScreen();
  expect(details()).toHaveDisplayValue("A Friday reminder");
  await user.press(button("feedback.retry"));

  expect(await screen.findByText(t("feedback.success.feature"))).toBeOnTheScreen();
  expect(
    screen.getByText(t("feedback.success.reply", { contact: "reader@example.com" }))
  ).toBeOnTheScreen();
  expect(button("feedback.success.done")).toBeEnabled();
  const [first, retry] = jest.mocked(submitFeedback).mock.calls.map(([request]) => request);
  expect(first.clientKey).toEqual(expect.any(String));
  expect(retry.clientKey).toBe(first.clientKey);
});

it("disables Send offline and shares a bug as a file while its log is enabled", async () => {
  await setOffline(true);
  await renderFeedback(`${href}?type=${Report.BUG}`);
  const user = userEvent.setup();

  expect(button("feedback.send")).toBeDisabled();
  expect(screen.getByText(t("feedback.offlineKept"))).toBeOnTheScreen();
  await user.press(button("feedback.offlineShare"));
  expect(shareLogAttachment).toHaveBeenCalledWith(LOG);
  expect(submitFeedback).not.toHaveBeenCalled();
  await user.press(logSwitch());
  expect(screen.queryByRole("button", { name: t("feedback.offlineShare") })).toBeNull();
});

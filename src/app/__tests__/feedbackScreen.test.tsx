// First: expo-router's testing library re-mocks Reanimated as it loads, and the
// screen must bind to the mock below, not to its empty one.
import FeedbackScreen from "@/app/settings/feedback";
import { AccessibilityInfo, Platform, StyleSheet } from "react-native";
import { act, userEvent, waitFor } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { ALARM_ISSUE_LABEL_KEY } from "@/constants/AlarmHub";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { FEEDBACK_AREA, FEEDBACK_STATUS_ID } from "@/constants/Feedback";
import { AppLocale, PlatformType } from "@/enums/app";
import { SKY_PART } from "@/components/ui/sky-background";
import i18n from "@/localization/i18n";
import {
  buildLogAttachment,
  pickImageAttachment,
  shareLogAttachment,
  submitFeedback,
  type FeedbackReceipt,
} from "@/services/feedback";
import { useAppStore } from "@/stores/app";
import { layOut } from "@/test-helpers/layout";
import { later } from "@/test-helpers/promises";
import { resetOffline, setOffline } from "@/test-helpers/offlineMock";
import { ThemeProvider } from "@/test-helpers/theme";
import { Attachment, Report, Tier, type OutgoingAttachment } from "@/types/feedback";
import { getAlarmDiagnosticReport } from "@/utils/alarmReport";
import { formatFileSizeLocale } from "@/utils/number";

import { LOG_EVENT } from "@/constants/LogEvents";
import { FEEDBACK_SEND_SOURCE } from "@/constants/logEvents/feedback";
import { AppLogger } from "@/utils/appLogger";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/services/feedback", () => ({
  ...jest.requireActual("@/services/feedback"),
  submitFeedback: jest.fn(),
  buildLogAttachment: jest.fn(),
  pickImageAttachment: jest.fn(),
  shareLogAttachment: jest.fn(),
}));
jest.mock("@/utils/alarmReport", () => ({
  ...jest.requireActual("@/utils/alarmReport"),
  getAlarmDiagnosticReport: jest.fn(),
}));

const LOG: OutgoingAttachment = {
  kind: Attachment.LOGS,
  mime: "text/plain",
  bytes: 4,
  body: "logs",
};
const RECEIPT: FeedbackReceipt = { id: "report-1", tier: Tier.BASIC };

const t = i18n.t.bind(i18n);
const PLATFORM = Platform.OS;

const renderFeedback = (initialUrl: string = BACK_DESTINATION.SETTINGS_FEEDBACK.href) =>
  renderRouter(
    { [BACK_DESTINATION.SETTINGS_FEEDBACK.route]: () => <FeedbackScreen /> },
    {
      initialUrl,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );

const sendButton = (key: string) => screen.getByRole("button", { name: t(key) });

beforeEach(() => {
  jest.clearAllMocks();
  resetOffline();
  useAppStore.setState({ locale: AppLocale.EN });
  jest.mocked(buildLogAttachment).mockResolvedValue(LOG);
});

describe("Feedback", () => {
  it("heads the screen with its name", async () => {
    await renderFeedback();

    expect(screen.getByRole("header", { name: t("feedback.title") })).toBeOnTheScreen();
  });

  it("draws the sky under the screen", async () => {
    await renderFeedback();

    const sky = screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true });
    expect(sky).toHaveLength(1);
  });

  it("sends a bug report with its logs and shows the reference", async () => {
    jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
    await renderFeedback();
    const user = userEvent.setup();

    await user.press(screen.getByLabelText(t("feedback.type.bug")));
    await user.press(sendButton("feedback.send"));

    expect(
      await screen.findByText(t("feedback.success.reference", { id: RECEIPT.id }))
    ).toBeTruthy();
    expect(submitFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ type: Report.BUG, attachments: [LOG] }),
      expect.any(Function)
    );
  });

  it("says the send failed, and its retry sends under the same key", async () => {
    const event = jest.spyOn(AppLogger, "event").mockImplementation(() => {
      throw new Error("log sink failed");
    });
    jest.mocked(submitFeedback).mockRejectedValueOnce(new Error()).mockResolvedValue(RECEIPT);
    await renderFeedback();
    const user = userEvent.setup();

    await user.press(screen.getByLabelText(t("feedback.type.feature")));
    await user.press(sendButton("feedback.send"));
    expect(await screen.findByText(t("feedback.error"))).toBeTruthy();

    await user.press(sendButton("feedback.retry"));

    expect(await screen.findByText(t("feedback.success.title"))).toBeTruthy();
    const [first, retry] = jest.mocked(submitFeedback).mock.calls.map(([input]) => input);
    expect(first.clientKey).toEqual(expect.any(String));
    expect(retry.clientKey).toBe(first.clientKey);
    expect(event).toHaveBeenCalledWith(LOG_EVENT.FEEDBACK_SEND_FAILED, {
      source: FEEDBACK_SEND_SOURCE.SETTINGS,
    });
    event.mockRestore();
  });

  // Jest runs as iOS, which has no live regions.
  describe("out loud", () => {
    const announce = AccessibilityInfo.announceForAccessibility;

    it("says the report arrived", async () => {
      jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
      await renderFeedback();
      const user = userEvent.setup();

      await user.press(screen.getByLabelText(t("feedback.type.feature")));
      await user.press(sendButton("feedback.send"));
      await screen.findByText(t("feedback.success.title"));

      expect(announce).toHaveBeenCalledWith(t("feedback.success.body"));
    });

    it("says the send failed, and says it again when a retry fails", async () => {
      jest.mocked(submitFeedback).mockRejectedValue(new Error());
      await renderFeedback();
      const user = userEvent.setup();

      await user.press(screen.getByLabelText(t("feedback.type.feature")));
      await user.press(sendButton("feedback.send"));
      await screen.findByText(t("feedback.error"));
      await user.press(sendButton("feedback.retry"));
      await screen.findByText(t("feedback.error"));

      const said = jest
        .mocked(announce)
        .mock.calls.filter(([text]) => text === t("feedback.error"));
      expect(said).toHaveLength(2);
    });

    it("says the phone is offline", async () => {
      await setOffline(true);
      await renderFeedback();

      expect(announce).toHaveBeenCalledWith(t("feedback.offline"));
    });

    it("says why an image was refused", async () => {
      jest.mocked(pickImageAttachment).mockResolvedValue({ ok: false, reason: "tooLarge" });
      await renderFeedback();
      const user = userEvent.setup();

      await user.press(sendButton("feedback.details.show"));
      await user.press(sendButton("feedback.image.add"));

      expect(await screen.findByText(t("feedback.image.tooLarge"))).toBeTruthy();
      expect(announce).toHaveBeenCalledWith(t("feedback.image.tooLarge"));
    });
  });

  // TalkBack says a change only on a region that is already drawn.
  describe("on Android", () => {
    beforeEach(() => {
      Platform.OS = PlatformType.ANDROID;
    });
    afterEach(() => {
      Platform.OS = PLATFORM;
    });

    it("says the report arrived", async () => {
      jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
      await renderFeedback();
      const user = userEvent.setup();

      await user.press(screen.getByLabelText(t("feedback.type.feature")));
      await user.press(sendButton("feedback.send"));
      const region = await screen.findByTestId(FEEDBACK_STATUS_ID.SENT);
      await layOut(region);

      expect(region).toHaveProp("accessibilityLabel", t("feedback.success.body"));
    });

    it("says the send failed through a region drawn before it", async () => {
      jest.mocked(submitFeedback).mockRejectedValue(new Error());
      await renderFeedback();
      const region = screen.getByTestId(FEEDBACK_STATUS_ID.FAILED);
      await layOut(region);
      const user = userEvent.setup();

      await user.press(screen.getByLabelText(t("feedback.type.feature")));
      await user.press(sendButton("feedback.send"));

      await waitFor(() => expect(region).toHaveProp("accessibilityLabel", t("feedback.error")));
      expect(screen.getByTestId(FEEDBACK_STATUS_ID.FAILED)).toBe(region);
    });

    it("says the phone is offline when the screen opens offline", async () => {
      await setOffline(true);
      await renderFeedback();
      const region = screen.getByTestId(FEEDBACK_STATUS_ID.OFFLINE);
      await layOut(region);

      expect(region).toHaveProp("accessibilityLabel", t("feedback.offline"));
    });

    it("says the phone went offline through a region drawn before it", async () => {
      await renderFeedback();
      const region = screen.getByTestId(FEEDBACK_STATUS_ID.OFFLINE);
      await layOut(region);
      expect(region).toHaveProp("accessibilityLabel", "");

      await setOffline(true);

      expect(region).toHaveProp("accessibilityLabel", t("feedback.offline"));
      expect(screen.getByTestId(FEEDBACK_STATUS_ID.OFFLINE)).toBe(region);
    });

    it("says why an image was refused through a region drawn before it", async () => {
      jest.mocked(pickImageAttachment).mockResolvedValue({ ok: false, reason: "tooLarge" });
      await renderFeedback();
      const user = userEvent.setup();
      await user.press(sendButton("feedback.details.show"));
      const region = screen.getByTestId(FEEDBACK_STATUS_ID.IMAGE);
      await layOut(region);

      await user.press(sendButton("feedback.image.add"));

      await waitFor(() =>
        expect(region).toHaveProp("accessibilityLabel", t("feedback.image.tooLarge"))
      );
    });

    // A swipe would otherwise reach an error the closed details do not show.
    it("leaves no stop for an image error inside the closed details", async () => {
      jest.mocked(pickImageAttachment).mockResolvedValue({ ok: false, reason: "tooLarge" });
      await renderFeedback();
      const user = userEvent.setup();
      await user.press(sendButton("feedback.details.show"));
      await layOut(screen.getByTestId(FEEDBACK_STATUS_ID.IMAGE));
      await user.press(sendButton("feedback.image.add"));
      await screen.findByText(t("feedback.image.tooLarge"));

      await user.press(sendButton("feedback.details.hide"));

      expect(screen.queryByLabelText(t("feedback.image.tooLarge"))).toBeNull();
    });
  });

  describe("about an alarm", () => {
    const ALARM_HEADER = "=== NEDAA ALARM DIAGNOSTIC REPORT ===";
    const FROM_ALARMS = `${BACK_DESTINATION.SETTINGS_FEEDBACK.href}?type=${Report.BUG}&area=${FEEDBACK_AREA.ALARMS}`;
    const areaChip = (key: string) => screen.queryByRole("radio", { name: t(key) });

    beforeEach(() => {
      jest
        .mocked(getAlarmDiagnosticReport)
        .mockImplementation(async (issue) => `${ALARM_HEADER}\nIssue: ${issue ?? "none"}`);
      // The bundle with the area's section first, as the service builds it.
      jest.mocked(buildLogAttachment).mockImplementation(async ({ preface } = {}) => ({
        ...LOG,
        body: preface ? `${preface}\n\n${LOG.body}` : LOG.body,
      }));
    });

    it("opens on a bug about the alarms, with Area and the alarm question in view", async () => {
      await renderFeedback(FROM_ALARMS);

      expect(screen.getByRole("radio", { name: t("feedback.type.bug") })).toBeSelected();
      expect(areaChip("feedback.area.alarms")).toBeSelected();
      expect(screen.getByText(t("feedback.alarmIssue.label"))).toBeOnTheScreen();
    });

    it("attaches the alarm details under their header, and the preview shows them", async () => {
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      expect(screen.getByText(t("report.contents.alarm"))).toBeOnTheScreen();
      await user.press(await screen.findByRole("button", { name: t("feedback.logs.preview") }));

      expect(screen.getByText(new RegExp(ALARM_HEADER))).toBeOnTheScreen();
    });

    it("sends the issue picked inside the alarm details", async () => {
      jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      await user.press(screen.getByRole("radio", { name: t(ALARM_ISSUE_LABEL_KEY.no_sound) }));
      await user.press(sendButton("feedback.send"));

      await waitFor(() => expect(submitFeedback).toHaveBeenCalled());
      const [{ attachments, area }] = jest.mocked(submitFeedback).mock.calls[0];
      expect(area).toBe(FEEDBACK_AREA.ALARMS);
      expect(attachments?.[0].body).toMatch(new RegExp(`^${ALARM_HEADER}\\nIssue: no_sound`));
    });

    it("sends no alarm details once the diagnostics are removed", async () => {
      jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      await user.press(sendButton("feedback.logs.remove"));
      expect(screen.queryByText(t("report.contents.alarm"))).toBeNull();
      await user.press(sendButton("feedback.send"));

      await waitFor(() =>
        expect(submitFeedback).toHaveBeenCalledWith(
          expect.objectContaining({ attachments: [] }),
          expect.any(Function)
        )
      );
    });

    it("asks nothing about the alarm for another area", async () => {
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      await user.press(screen.getByRole("radio", { name: t("feedback.area.qibla") }));

      expect(screen.queryByText(t("feedback.alarmIssue.label"))).toBeNull();
      expect(screen.queryByText(t("report.contents.alarm"))).toBeNull();
    });

    it("keeps Area under the details for a suggestion", async () => {
      await renderFeedback();
      const user = userEvent.setup();

      await user.press(screen.getByLabelText(t("feedback.type.feature")));

      expect(areaChip("feedback.area.alarms")).toBeNull();
    });

    it("offers the report file with the note while offline", async () => {
      await setOffline(true);
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      await user.type(screen.getByLabelText(t("feedback.messageLabel")), "Silent at Fajr");
      await user.press(sendButton("feedback.offlineShare"));

      await waitFor(() => expect(shareLogAttachment).toHaveBeenCalled());
      expect(buildLogAttachment).toHaveBeenLastCalledWith(
        expect.objectContaining({ description: "Silent at Fajr" })
      );
      expect(jest.mocked(shareLogAttachment).mock.calls[0][0].body).toMatch(
        new RegExp(`^${ALARM_HEADER}`)
      );
      expect(submitFeedback).not.toHaveBeenCalled();
    });

    it("says the file could not be shared, and shares once on a double tap", async () => {
      await setOffline(true);
      const shared = later();
      jest.mocked(shareLogAttachment).mockReturnValueOnce(shared.promise);
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      const share = sendButton("feedback.offlineShare");
      await user.press(share);
      await user.press(share);
      expect(shareLogAttachment).toHaveBeenCalledTimes(1);

      await act(async () => shared.fail(new Error("No share sheet")));

      expect(await screen.findByText(t("feedback.shareError"))).toBeOnTheScreen();
      expect(screen.queryByText(t("feedback.error"))).toBeNull();
    });

    it("says a failed send in its own words after a failed share", async () => {
      await setOffline(true);
      jest.mocked(shareLogAttachment).mockRejectedValueOnce(new Error("No share sheet"));
      jest.mocked(submitFeedback).mockRejectedValueOnce(new Error("Server error"));
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      await user.type(screen.getByLabelText(t("feedback.messageLabel")), "Silent at Fajr");
      await user.press(sendButton("feedback.offlineShare"));
      await screen.findByText(t("feedback.shareError"));

      await setOffline(false);
      await user.press(sendButton("feedback.send"));

      expect(await screen.findByText(t("feedback.error"))).toBeOnTheScreen();
      expect(screen.queryByText(t("feedback.shareError"))).toBeNull();
    });

    it("says that a second press on the chosen issue clears it", async () => {
      await renderFeedback(FROM_ALARMS);
      const user = userEvent.setup();

      await user.press(screen.getByRole("radio", { name: t(ALARM_ISSUE_LABEL_KEY.no_sound) }));

      expect(screen.getByRole("radio", { name: t(ALARM_ISSUE_LABEL_KEY.no_sound) })).toHaveProp(
        "accessibilityHint",
        t("a11y.feedback.clearIssueHint")
      );
    });

    it("offers no file while online", async () => {
      await renderFeedback(FROM_ALARMS);

      expect(screen.queryByRole("button", { name: t("feedback.offlineShare") })).toBeNull();
    });
  });

  it("opens the plain form for a type or area it does not know", async () => {
    await renderFeedback(`${BACK_DESTINATION.SETTINGS_FEEDBACK.href}?type=nonsense&area=nowhere`);

    for (const key of ["feedback.type.bug", "feedback.type.feature"]) {
      expect(screen.getByRole("radio", { name: t(key) })).not.toBeSelected();
    }
    expect(screen.queryByRole("radio", { selected: true })).toBeNull();
    expect(screen.queryByText(t("feedback.alarmIssue.label"))).toBeNull();
  });

  describe("what is sent", () => {
    it("names the Athkar audio settings for a report about Athkar", async () => {
      await renderFeedback(
        `${BACK_DESTINATION.SETTINGS_FEEDBACK.href}?type=${Report.BUG}&area=${FEEDBACK_AREA.ATHKAR}`
      );
      const user = userEvent.setup();

      expect(screen.getByText(t("report.contents.athkar"))).toBeOnTheScreen();

      await user.press(sendButton("feedback.logs.remove"));
      expect(screen.queryByText(t("report.contents.athkar"))).toBeNull();
    });

    it("names the app and phone details on every report", async () => {
      await renderFeedback();

      expect(screen.getByText(t("report.contents.device"))).toBeOnTheScreen();
      expect(screen.queryByText(t("report.contents.log"))).toBeNull();
    });

    it("names the log while the diagnostics go, and drops it once removed", async () => {
      await renderFeedback();
      const user = userEvent.setup();

      await user.press(screen.getByLabelText(t("feedback.type.bug")));
      expect(screen.getByText(t("report.contents.log"))).toBeOnTheScreen();

      await user.press(sendButton("feedback.logs.remove"));

      expect(screen.queryByText(t("report.contents.log"))).toBeNull();
      expect(screen.getByText(t("report.contents.device"))).toBeOnTheScreen();
    });
  });

  it("names the log preview for what a press does, and says if it is open", async () => {
    await renderFeedback();
    const user = userEvent.setup();

    await user.press(screen.getByLabelText(t("feedback.type.bug")));
    const preview = await screen.findByRole("button", { name: t("feedback.logs.preview") });
    expect(preview).toBeCollapsed();

    await user.press(preview);

    expect(sendButton("feedback.logs.hidePreview")).toBeExpanded();
  });

  it("names the send button for the send under way", async () => {
    jest.mocked(submitFeedback).mockReturnValue(new Promise(() => {}));
    await renderFeedback();
    const user = userEvent.setup();

    await user.press(screen.getByLabelText(t("feedback.type.feature")));
    await user.press(sendButton("feedback.send"));

    expect(await screen.findByRole("button", { name: t("feedback.sending") })).toBeDisabled();
  });

  it("lets the form's scroll view inset itself for the keyboard", async () => {
    await renderFeedback();

    let node = screen.getByLabelText(t("feedback.contactLabel")).parent;
    while (node && node.props.keyboardShouldPersistTaps === undefined) node = node.parent;

    expect(node).toHaveProp("automaticallyAdjustKeyboardInsets", true);
  });

  it("leaves the height of the reply field to its text", async () => {
    await renderFeedback();

    const field = screen.getByLabelText(t("feedback.contactLabel"));
    expect(StyleSheet.flatten(field.props.style).height).toBe("auto");
  });

  it("writes the size of the logs in the reader's units", async () => {
    await renderFeedback();
    const user = userEvent.setup();

    await user.press(screen.getByLabelText(t("feedback.type.bug")));

    expect(await screen.findByText(formatFileSizeLocale(LOG.bytes, t))).toBeTruthy();
  });

  it.each(["feedback.typeLabel", "feedback.area.label"])("groups the %s choices", async (label) => {
    await renderFeedback();

    await userEvent.setup().press(sendButton("feedback.details.show"));

    // The drawn title carries the same words, so the group is the labelled one.
    expect(screen.getByLabelText(t(label))).toHaveProp("accessibilityRole", "radiogroup");
  });

  it("says that a second press on the chosen area clears it", async () => {
    await renderFeedback();
    const user = userEvent.setup();

    await user.press(sendButton("feedback.details.show"));
    const area = screen.getByRole("radio", { name: t("feedback.area.quran") });
    expect(area).not.toHaveProp("accessibilityHint");

    await user.press(area);
    expect(screen.getByRole("radio", { name: t("feedback.area.quran") })).toHaveProp(
      "accessibilityHint",
      t("a11y.feedback.clearAreaHint")
    );
  });
});

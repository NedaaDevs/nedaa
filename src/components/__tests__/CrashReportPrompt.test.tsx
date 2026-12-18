import { AccessibilityInfo, Platform, StyleSheet } from "react-native";
import { act, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";

import CrashReportPrompt from "@/components/CrashReportPrompt";
import { ALARM_SCREEN_PATH } from "@/constants/Alarm";
import { E2E_ID } from "@/constants/E2E";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { CRASH_REPORT_STATUS_ID } from "@/constants/Feedback";
import { PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { buildLogAttachment, submitFeedback, type FeedbackReceipt } from "@/services/feedback";
import { gorhomStops, modalProps, sheetScrollerOf } from "@/test-helpers/bottomSheetMock";
import { androidBack } from "@/test-helpers/backHandler";
import { layOut } from "@/test-helpers/layout";
import { resetOffline, setOffline } from "@/test-helpers/offlineMock";
import { later } from "@/test-helpers/promises";
import { DYNAMIC_ISLAND_INSETS } from "@/test-helpers/safeAreaInsets";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { usePendingReportStore } from "@/stores/pendingReport";
import { Attachment, Tier, type OutgoingAttachment } from "@/types/feedback";
import { useCrashPromptTurn } from "@/hooks/useCrashPromptTurn";
import { clearPendingReport, readPendingReport } from "@/utils/crashHandler";

import { LOG_EVENT } from "@/constants/LogEvents";
import { FEEDBACK_SEND_SOURCE } from "@/constants/logEvents/feedback";
import { AppLogger } from "@/utils/appLogger";

let mockPathname = "/";
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  usePathname: () => mockPathname,
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: jest.fn(),
}));
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));
jest.mock("@/hooks/useCrashPromptTurn", () => ({ useCrashPromptTurn: jest.fn() }));
jest.mock("@/services/feedback", () => ({
  ...jest.requireActual("@/services/feedback"),
  submitFeedback: jest.fn(),
  buildLogAttachment: jest.fn(),
}));
// A report from the last launch that is still worth sending.
jest.mock("@/utils/crashHandler", () => ({
  readPendingReport: jest.fn(),
  isPendingReportActionable: () => true,
  clearPendingReport: jest.fn(),
}));

const LOG: OutgoingAttachment = {
  kind: Attachment.LOGS,
  mime: "text/plain",
  bytes: 4,
  body: "logs",
};
const RECEIPT: FeedbackReceipt = { id: "report-1", tier: Tier.BASIC };
const PLATFORM = Platform.OS;
const t = i18n.t.bind(i18n);
const announce = jest.mocked(AccessibilityInfo.announceForAccessibility);

const pressButton = (key: string) => userEvent.press(screen.getByRole("button", { name: t(key) }));

describe("CrashReportPrompt", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(readPendingReport).mockReturnValue({} as ReturnType<typeof readPendingReport>);
    resetOffline();
    jest.mocked(useSafeAreaInsets).mockReturnValue(DYNAMIC_ISLAND_INSETS);
    jest.mocked(buildLogAttachment).mockResolvedValue(LOG);
    jest.mocked(useCrashPromptTurn).mockReturnValue(true);
    mockPathname = "/";
  });

  it("adds no screen-reader stop of gorhom's own", async () => {
    await renderWithTheme(<CrashReportPrompt />);

    expect(gorhomStops()).toEqual([]);
  });

  it("carries the id the capture tool refuses a still by", async () => {
    await renderWithTheme(<CrashReportPrompt />);

    expect(screen.getByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeOnTheScreen();
  });

  it("leaves the id off the screen when no crash is pending", async () => {
    jest.mocked(readPendingReport).mockReturnValue(null);
    await renderWithTheme(<CrashReportPrompt />);

    expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();
  });

  // The keyboard lifts the sheet no higher than its top inset.
  it("keeps the sheet the $5 step below the status bar", async () => {
    await renderWithTheme(<CrashReportPrompt />);

    expect(modalProps.mock.lastCall?.[0].topInset).toBe(
      DYNAMIC_ISLAND_INSETS.top + getTokenValue("$5", "space")
    );
  });

  it("stays a bottom sheet no wider than a dialog in a wide window", async () => {
    await setWindow(WINDOWS.freeForm);
    await renderWithTheme(<CrashReportPrompt />);

    const props = modalProps.mock.lastCall?.[0];
    const each = (WINDOWS.freeForm.width - EXPANDED_WIDTH.DIALOG) / 2;
    expect(StyleSheet.flatten(props?.style)).toEqual({ marginStart: each, marginEnd: each });
    expect(props?.detached).toBeFalsy();
    await setWindow(PHONE);
  });

  // A body taller than the room under the top inset scrolls to its last row.
  it("scrolls its body, and a tap lands with the keyboard up", async () => {
    await renderWithTheme(<CrashReportPrompt />);

    await pressButton("report.addNote");

    const send = screen.getByRole("button", { name: t("crashPrompt.send") });
    expect(sheetScrollerOf(send)).toHaveProp("keyboardShouldPersistTaps", "handled");
  });

  it("closes from a backdrop named in the app's language", async () => {
    await renderWithTheme(<CrashReportPrompt />);

    await userEvent.press(screen.getByRole("button", { name: t("a11y.dismiss") }));

    expect(clearPendingReport).toHaveBeenCalledTimes(1);
  });

  describe("while it sends", () => {
    it("ignores a tap outside", async () => {
      const sent = later<FeedbackReceipt>();
      jest.mocked(submitFeedback).mockReturnValue(sent.promise);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("crashPrompt.send");
      await userEvent.press(screen.getByRole("button", { name: t("a11y.dismiss") }));

      expect(screen.getByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeOnTheScreen();
      expect(clearPendingReport).not.toHaveBeenCalled();
      await act(async () => sent.release(RECEIPT));
      expect(screen.getByText(t("feedback.success.title"))).toBeOnTheScreen();
    });

    it("keeps the report if the sheet closes before the answer", async () => {
      const sent = later<FeedbackReceipt>();
      jest.mocked(submitFeedback).mockReturnValue(sent.promise);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("crashPrompt.send");
      await act(async () => modalProps.mock.lastCall?.[0].onDismiss?.());

      expect(clearPendingReport).not.toHaveBeenCalled();
    });
  });

  // An alarm screen opens under the sheet's layer on Android.
  it("steps aside for an alarm screen and keeps the report", async () => {
    const view = await renderWithTheme(<CrashReportPrompt />);

    mockPathname = ALARM_SCREEN_PATH.RING;
    await view.rerender(<CrashReportPrompt />);

    expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();
    expect(clearPendingReport).not.toHaveBeenCalled();
  });

  describe("waits for its turn", () => {
    it("stays closed while the moment is busy", async () => {
      jest.mocked(useCrashPromptTurn).mockReturnValue(false);
      await renderWithTheme(<CrashReportPrompt />);

      expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();
      expect(clearPendingReport).not.toHaveBeenCalled();
    });

    it("opens for a report that lands in a busy moment once it is calm", async () => {
      jest.mocked(readPendingReport).mockReturnValue(null);
      jest.mocked(useCrashPromptTurn).mockReturnValue(false);
      const view = await renderWithTheme(<CrashReportPrompt />);

      jest.mocked(readPendingReport).mockReturnValue({} as ReturnType<typeof readPendingReport>);
      await act(async () => usePendingReportStore.getState().notify());
      expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();

      jest.mocked(useCrashPromptTurn).mockReturnValue(true);
      await view.rerender(<CrashReportPrompt />);
      expect(screen.getByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeOnTheScreen();
    });

    it("opens once the moment is calm", async () => {
      jest.mocked(useCrashPromptTurn).mockReturnValue(false);
      const view = await renderWithTheme(<CrashReportPrompt />);

      jest.mocked(useCrashPromptTurn).mockReturnValue(true);
      await view.rerender(<CrashReportPrompt />);

      expect(screen.getByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeOnTheScreen();
    });
  });

  it("names the problem in a header", async () => {
    await renderWithTheme(<CrashReportPrompt />);

    expect(screen.getByRole("header", { name: t("crashPrompt.title") })).toBeOnTheScreen();
  });

  it("drops the report on Don't send", async () => {
    await renderWithTheme(<CrashReportPrompt />);

    await pressButton("crashPrompt.dontSend");

    expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();
    expect(clearPendingReport).toHaveBeenCalledTimes(1);
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  it("moves the reader to the list it opens", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    await renderWithTheme(<CrashReportPrompt />);

    await pressButton("report.seeContents");
    const title = screen.getByText(t("report.contents.title"));
    await layOut(title);

    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("lists what is sent, with no way to reach the person", async () => {
    await renderWithTheme(<CrashReportPrompt />);
    expect(screen.queryByText(t("report.contents.title"))).toBeNull();

    await pressButton("report.seeContents");

    expect(screen.getByText(t("report.contents.log"))).toBeOnTheScreen();
    expect(screen.getByText(t("report.contents.device"))).toBeOnTheScreen();
    expect(screen.getByText(t("report.contents.note"))).toBeOnTheScreen();
    expect(screen.queryByText(t("feedback.reply.label"))).toBeNull();
  });

  describe("the log preview", () => {
    const PREVIEWED: OutgoingAttachment = { ...LOG, body: "previewed log" };

    it("shows the log in the sheet's own scroll, with no scroll of its own", async () => {
      jest.mocked(buildLogAttachment).mockResolvedValueOnce(PREVIEWED);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("report.seeContents");
      await pressButton("feedback.logs.preview");

      const text = await screen.findByText("previewed log");
      const scroller = sheetScrollerOf(text);
      let host = text.parent;
      while (host && host !== scroller) {
        expect(host.type).not.toBe("RCTScrollView");
        host = host.parent;
      }
      expect(scroller).not.toBeNull();
      expect(screen.getByRole("button", { name: t("feedback.logs.hidePreview") })).toBeExpanded();
    });

    it("stays closed when the log cannot be built, and a second tap tries again", async () => {
      jest
        .mocked(buildLogAttachment)
        .mockRejectedValueOnce(new Error())
        .mockResolvedValueOnce(PREVIEWED);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("report.seeContents");
      await pressButton("feedback.logs.preview");
      expect(screen.getByRole("button", { name: t("feedback.logs.preview") })).toBeCollapsed();

      await pressButton("feedback.logs.preview");

      expect(await screen.findByText("previewed log")).toBeOnTheScreen();
      expect(buildLogAttachment).toHaveBeenCalledTimes(2);
    });

    it("sends the log the person previewed, built once", async () => {
      jest.mocked(buildLogAttachment).mockResolvedValueOnce(PREVIEWED);
      jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("report.seeContents");
      await pressButton("feedback.logs.preview");
      await screen.findByText("previewed log");
      await pressButton("crashPrompt.send");

      expect(submitFeedback).toHaveBeenCalledWith(
        expect.objectContaining({ attachments: [PREVIEWED] })
      );
      expect(buildLogAttachment).toHaveBeenCalledTimes(1);
    });
  });

  it("sends the note the person adds", async () => {
    jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
    await renderWithTheme(<CrashReportPrompt />);

    await pressButton("report.addNote");
    await userEvent.type(screen.getByLabelText(t("crashPrompt.noteHint")), "Playing a recitation");
    await pressButton("crashPrompt.send");

    expect(submitFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Playing a recitation", attachments: [LOG] })
    );
    expect(jest.mocked(submitFeedback).mock.lastCall?.[0]).not.toHaveProperty("contact");
  });

  describe("offline", () => {
    beforeEach(() => setOffline(true));

    it("offers no send, and its close keeps the report", async () => {
      await renderWithTheme(<CrashReportPrompt />);
      expect(screen.queryByRole("button", { name: t("crashPrompt.send") })).toBeNull();

      await pressButton("common.close");

      expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();
      expect(clearPendingReport).not.toHaveBeenCalled();
    });

    it("asks no second time this launch about a kept report", async () => {
      const view = await renderWithTheme(<CrashReportPrompt />);
      await pressButton("common.close");

      jest.mocked(useCrashPromptTurn).mockReturnValue(false);
      await view.rerender(<CrashReportPrompt />);
      jest.mocked(useCrashPromptTurn).mockReturnValue(true);
      await view.rerender(<CrashReportPrompt />);

      expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();
    });

    it("keeps the report through the backdrop", async () => {
      await renderWithTheme(<CrashReportPrompt />);

      await userEvent.press(screen.getByRole("button", { name: t("a11y.dismiss") }));

      expect(clearPendingReport).not.toHaveBeenCalled();
    });
  });

  describe("Android's back", () => {
    beforeEach(() => {
      Platform.OS = PlatformType.ANDROID;
    });
    afterEach(() => {
      Platform.OS = PLATFORM;
    });

    it("closes the sheet, not the screen behind it", async () => {
      const back = androidBack();
      await renderWithTheme(<CrashReportPrompt />);

      expect(await back()).toBe(true);
      expect(screen.queryByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeNull();
      expect(clearPendingReport).toHaveBeenCalledTimes(1);
    });

    it("leaves the sheet open while it sends", async () => {
      const back = androidBack();
      jest.mocked(submitFeedback).mockReturnValue(later<FeedbackReceipt>().promise);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("crashPrompt.send");

      expect(await back()).toBe(true);
      expect(screen.getByTestId(E2E_ID.CRASH_REPORT_PROMPT)).toBeOnTheScreen();
      expect(clearPendingReport).not.toHaveBeenCalled();
    });
  });

  // Jest runs as iOS, which has no live regions.
  describe("out loud", () => {
    it("says the report arrived", async () => {
      jest.mocked(submitFeedback).mockResolvedValue(RECEIPT);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("crashPrompt.send");
      await screen.findByText(t("feedback.success.title"));

      expect(announce).toHaveBeenCalledWith(t("feedback.success.body"));
    });

    it("says the send failed, and says it again when a retry fails", async () => {
      const event = jest.spyOn(AppLogger, "event").mockImplementation(() => {
        throw new Error("log sink failed");
      });
      const retry = later<FeedbackReceipt>();
      jest
        .mocked(submitFeedback)
        .mockRejectedValueOnce(new Error())
        .mockReturnValueOnce(retry.promise);
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("crashPrompt.send");
      await screen.findByText(t("feedback.error"));
      await pressButton("feedback.retry");
      // A retry in flight takes the error off the screen.
      expect(screen.queryByText(t("feedback.error"))).toBeNull();
      await act(async () => retry.fail(new Error()));

      const said = announce.mock.calls.filter(([text]) => text === t("feedback.error"));
      expect(said).toHaveLength(2);
      expect(event).toHaveBeenCalledWith(LOG_EVENT.FEEDBACK_SEND_FAILED, {
        source: FEEDBACK_SEND_SOURCE.CRASH_PROMPT,
      });
      event.mockRestore();
    });

    it("says the phone is offline", async () => {
      await setOffline(true);
      await renderWithTheme(<CrashReportPrompt />);

      expect(announce).toHaveBeenCalledWith(t("crashPrompt.offline"));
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
      await renderWithTheme(<CrashReportPrompt />);

      await pressButton("crashPrompt.send");
      const region = await screen.findByTestId(CRASH_REPORT_STATUS_ID.SENT);
      await layOut(region);

      expect(region).toHaveProp("accessibilityLabel", t("feedback.success.body"));
    });

    it("says the send failed through a region drawn before it", async () => {
      jest.mocked(submitFeedback).mockRejectedValue(new Error());
      await renderWithTheme(<CrashReportPrompt />);
      const region = screen.getByTestId(CRASH_REPORT_STATUS_ID.FAILED);
      await layOut(region);

      await pressButton("crashPrompt.send");

      await waitFor(() => expect(region).toHaveProp("accessibilityLabel", t("feedback.error")));
      expect(screen.getByTestId(CRASH_REPORT_STATUS_ID.FAILED)).toBe(region);
    });

    it("says the phone is offline when the prompt opens offline", async () => {
      await setOffline(true);
      await renderWithTheme(<CrashReportPrompt />);
      const region = screen.getByTestId(CRASH_REPORT_STATUS_ID.OFFLINE);
      await layOut(region);

      expect(region).toHaveProp("accessibilityLabel", t("crashPrompt.offline"));
    });

    it("says the phone went offline through a region drawn before it", async () => {
      await renderWithTheme(<CrashReportPrompt />);
      const region = screen.getByTestId(CRASH_REPORT_STATUS_ID.OFFLINE);
      await layOut(region);
      expect(region).toHaveProp("accessibilityLabel", "");

      await setOffline(true);

      expect(region).toHaveProp("accessibilityLabel", t("crashPrompt.offline"));
      expect(screen.getByTestId(CRASH_REPORT_STATUS_ID.OFFLINE)).toBe(region);
    });
  });
});

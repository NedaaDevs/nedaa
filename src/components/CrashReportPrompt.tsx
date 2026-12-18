import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePathname } from "expo-router";
import {
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { ChevronDown, Plus } from "lucide-react-native";

import { LogPreview } from "@/components/report/LogPreview";
import { ReportContents } from "@/components/report/ReportContents";
import { sheetMargins } from "@/components/ui/actionsheet/presentation";
import { Button } from "@/components/ui/button";
import { Callout, CALLOUT_TONE } from "@/components/ui/callout";
import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import {
  DismissBackdrop,
  SheetBackground,
  SilentHandle,
  UNGROUPED_CONTENT,
  useSheetTopInset,
} from "@/components/ui/sheet-chrome";
import { SheetInput } from "@/components/ui/sheet-input";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { useTheme } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { isAlarmScreenPath } from "@/constants/Alarm";
import { E2E_ID } from "@/constants/E2E";
import { CRASH_REPORT_STATUS_ID } from "@/constants/Feedback";
import { FEEDBACK_SEND_SOURCE } from "@/constants/logEvents/feedback";
import { useRTL } from "@/contexts/RTLContext";
import { useCrashPromptTurn } from "@/hooks/useCrashPromptTurn";
import { useIsOffline } from "@/hooks/useIsOffline";
import { buildLogAttachment, generateClientKey, submitFeedback } from "@/services/feedback";
import { usePendingReportStore } from "@/stores/pendingReport";
import { Report, SEND_STATUS, type OutgoingAttachment, type SendStatus } from "@/types/feedback";
import {
  clearPendingReport,
  isPendingReportActionable,
  readPendingReport,
} from "@/utils/crashHandler";
import { layoutFocus } from "@/utils/layoutFocus";
import { logFeedbackSendFailure } from "@/utils/feedbackLog";

/** Asks to send the report a crash left; offline, a close keeps it. */
const CrashReportPrompt = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const { width } = useWindowDimensions();
  const topInset = useSheetTopInset();
  const ref = useRef<BottomSheetModal>(null);
  const offline = useIsOffline();
  const turn = useCrashPromptTurn();
  const alarmScreen = isAlarmScreenPath(usePathname());
  const [open, setOpen] = useState(false);
  // A send's answer lands only on the sheet that asked for it.
  const shown = useRef(false);
  // Set when the app closes the sheet for an alarm; the report stays.
  const keep = useRef(false);
  const [contentsTitle] = useState(layoutFocus);
  // The sentinel already asked about; a kept one waits for the next launch.
  const askedNonce = useRef<number | null>(null);
  const [status, setStatus] = useState<SendStatus>(SEND_STATUS.IDLE);
  const [contentsShown, setContentsShown] = useState(false);
  // The log the preview showed; a send carries this one, not a new build.
  const [log, setLog] = useState<OutgoingAttachment | null>(null);
  const logBuild = useRef<Promise<OutgoingAttachment> | null>(null);
  const [noteShown, setNoteShown] = useState(false);
  const [note, setNote] = useState("");
  // One key across retries, so an unclear failure sends no second report.
  const clientKey = useRef<string | null>(null);

  // The native-diagnostics drain writes the sentinel after the first run; its
  // nonce brings the check back this launch.
  const pendingNonce = usePendingReportStore((s) => s.nonce);

  useEffect(() => {
    if (askedNonce.current === pendingNonce) return;
    const pending = readPendingReport();
    if (!pending) return;
    // Too old, or from another build of the app.
    if (!isPendingReportActionable(pending)) clearPendingReport();
    else if (turn) {
      askedNonce.current = pendingNonce;
      ref.current?.present();
    }
  }, [pendingNonce, turn]);

  const submitting = status === SEND_STATUS.SUBMITTING;

  useEffect(() => {
    if (!open || !alarmScreen) return;
    keep.current = true;
    ref.current?.dismiss();
  }, [open, alarmScreen]);

  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!submitting) ref.current?.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [open, submitting]);

  // One build per open sheet, shared by the preview and the send.
  const buildLog = useCallback(() => {
    if (logBuild.current) return logBuild.current;
    const build = buildLogAttachment({ category: "Crash" });
    logBuild.current = build;
    // A build that outlives its sheet sets nothing on the next one.
    build.then(
      (attachment) => {
        if (logBuild.current === build) setLog(attachment);
      },
      () => {
        if (logBuild.current === build) logBuild.current = null;
      }
    );
    return build;
  }, []);

  const send = useCallback(async () => {
    setStatus(SEND_STATUS.SUBMITTING);
    try {
      if (!clientKey.current) clientKey.current = generateClientKey();
      const logs = await buildLog();
      await submitFeedback({
        type: Report.CRASH,
        message: note.trim() || undefined,
        attachments: [logs],
        clientKey: clientKey.current,
      });
      clearPendingReport();
      if (shown.current) setStatus(SEND_STATUS.SUCCESS);
    } catch {
      logFeedbackSendFailure(FEEDBACK_SEND_SOURCE.CRASH_PROMPT);
      if (shown.current) setStatus(SEND_STATUS.ERROR);
    }
  }, [note, buildLog]);

  const close = useCallback(() => ref.current?.dismiss(), []);

  // A close drops the report unless it went or is going, the phone is
  // offline, or an alarm closed the sheet.
  const onDismiss = () => {
    const kept = offline || keep.current || status === SEND_STATUS.SUBMITTING;
    if (status !== SEND_STATUS.SUCCESS && !kept) clearPendingReport();
    shown.current = false;
    keep.current = false;
    setOpen(false);
    setStatus(SEND_STATUS.IDLE);
    setContentsShown(false);
    setLog(null);
    logBuild.current = null;
    setNoteShown(false);
    setNote("");
    clientKey.current = null;
  };

  // A tap outside does nothing while the report is on its way.
  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <DismissBackdrop {...props} pressBehavior={submitting ? "none" : "close"} />
    ),
    [submitting]
  );

  const showContents = () => {
    setContentsShown(true);
    contentsTitle.focus();
  };

  return (
    <BottomSheetModal
      ref={ref}
      onChange={(index) => {
        if (index >= 0) shown.current = true;
        setOpen(index >= 0);
      }}
      onDismiss={onDismiss}
      enablePanDownToClose={!submitting}
      enableDynamicSizing
      topInset={topInset}
      style={sheetMargins(width, insets, isRTL)}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      {...UNGROUPED_CONTENT}
      backdropComponent={backdrop}
      backgroundComponent={SheetBackground}
      handleComponent={SilentHandle}
      backgroundStyle={{ backgroundColor: theme.raised.val }}
      handleIndicatorStyle={{ backgroundColor: theme.handle.val }}>
      {/* Scrolls when the body is taller than the room under the top inset. */}
      <BottomSheetScrollView
        testID={E2E_ID.CRASH_REPORT_PROMPT}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 4,
          paddingBottom: Math.max(insets.bottom, 16) + 8,
        }}>
        {status === SEND_STATUS.SUCCESS ? (
          <VStack gap="$3">
            <Text size="lg" bold typography="title" color="$fg" accessibilityRole="header">
              {t("feedback.success.title")}
            </Text>
            <Text size="md" color="$muted">
              {t("feedback.success.body")}
            </Text>
            <SpokenStatus
              testID={CRASH_REPORT_STATUS_ID.SENT}
              message={t("feedback.success.body")}
            />
            <Button onPress={close} width="100%" accessibilityLabel={t("feedback.success.done")}>
              <Button.Text>{t("feedback.success.done")}</Button.Text>
            </Button>
          </VStack>
        ) : (
          <VStack gap="$4">
            <VStack gap="$2">
              <Text size="lg" bold typography="title" color="$fg" accessibilityRole="header">
                {t("crashPrompt.title")}
              </Text>
              <Text size="md" color="$muted">
                {t("crashPrompt.lead")} {t("crashPrompt.contents")}
              </Text>
            </VStack>

            {contentsShown ? (
              <ReportContents
                log
                note
                titleFocus={contentsTitle}
                footer={
                  <LogPreview
                    body={typeof log?.body === "string" ? log.body : undefined}
                    onOpen={buildLog}
                  />
                }
              />
            ) : null}

            {noteShown ? (
              <SheetInput
                variant="boxed"
                value={note}
                onChangeText={setNote}
                editable={!submitting}
                placeholder={t("crashPrompt.noteHint")}
                multiline
                autoFocus
                accessibilityLabel={t("crashPrompt.noteHint")}
              />
            ) : null}

            {contentsShown && noteShown ? null : (
              <HStack gap="$5" flexWrap="wrap">
                {contentsShown ? null : (
                  <TextAction
                    label={t("report.seeContents")}
                    icon={ChevronDown}
                    onPress={showContents}
                  />
                )}
                {noteShown ? null : (
                  <TextAction
                    label={t("report.addNote")}
                    icon={Plus}
                    onPress={() => setNoteShown(true)}
                  />
                )}
              </HStack>
            )}

            {offline ? (
              <Callout body={t("crashPrompt.offline")} tone={CALLOUT_TONE.INFO} live={false} />
            ) : null}
            {status === SEND_STATUS.ERROR ? (
              <Text size="sm" color="$danger">
                {t("feedback.error")}
              </Text>
            ) : null}
            {/* Mounted before either status, so TalkBack hears each change. */}
            <SpokenStatus
              testID={CRASH_REPORT_STATUS_ID.OFFLINE}
              message={offline ? t("crashPrompt.offline") : null}
            />
            <SpokenStatus
              testID={CRASH_REPORT_STATUS_ID.FAILED}
              message={status === SEND_STATUS.ERROR ? t("feedback.error") : null}
            />

            {offline ? (
              <Button intent="outline" onPress={close} accessibilityLabel={t("common.close")}>
                <Button.Text>{t("common.close")}</Button.Text>
              </Button>
            ) : (
              <VStack gap="$1">
                <Button
                  onPress={send}
                  disabled={submitting}
                  accessibilityLabel={t(
                    status === SEND_STATUS.ERROR ? "feedback.retry" : "crashPrompt.send"
                  )}>
                  {submitting ? (
                    <Button.Spinner />
                  ) : (
                    <Button.Text>
                      {t(status === SEND_STATUS.ERROR ? "feedback.retry" : "crashPrompt.send")}
                    </Button.Text>
                  )}
                </Button>
                <Button
                  intent="link"
                  onPress={close}
                  disabled={submitting}
                  accessibilityLabel={t("crashPrompt.dontSend")}>
                  <Button.Text>{t("crashPrompt.dontSend")}</Button.Text>
                </Button>
              </VStack>
            )}
          </VStack>
        )}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
};

export default CrashReportPrompt;

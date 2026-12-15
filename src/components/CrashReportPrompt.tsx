import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheetModal, BottomSheetScrollView } from "@gorhom/bottom-sheet";
import {
  DismissBackdrop,
  SheetBackground,
  sheetSideMargins,
  SilentHandle,
  UNGROUPED_CONTENT,
  useSheetTopInset,
} from "@/components/ui/sheet-chrome";
import { useRTL } from "@/contexts/RTLContext";
import { SheetInput } from "@/components/ui/sheet-input";
import { useTheme } from "@/components/ui/theme-color";

import { WifiOff } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Button } from "@/components/ui/button";
import { SpokenStatus } from "@/components/ui/live-region";
import { E2E_ID } from "@/constants/E2E";
import { CRASH_REPORT_STATUS_ID } from "@/constants/Feedback";
import {
  readPendingReport,
  clearPendingReport,
  isPendingReportActionable,
} from "@/utils/crashHandler";
import { usePendingReportStore } from "@/stores/pendingReport";
import { submitFeedback, buildLogAttachment, generateClientKey } from "@/services/feedback";
import { useIsOffline } from "@/hooks/useIsOffline";
import { Report } from "@/types/feedback";

type Status = "idle" | "submitting" | "success" | "error";

// Shown once on the launch after a crash (a sentinel was written by the crash hook/native drain).
// "Send report" submits a crash report directly in one tap — the crash context is already known,
// so unlike the bug/feedback flow it does not open the full form.
const CrashReportPrompt = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const topInset = useSheetTopInset();
  const ref = useRef<BottomSheetModal>(null);
  const offline = useIsOffline();
  const [status, setStatus] = useState<Status>("idle");
  const [note, setNote] = useState("");
  // Reused across retries so an ambiguous failure can't produce a duplicate report.
  const clientKey = useRef<string | null>(null);

  // Re-checked when the sentinel nonce bumps: the native-diagnostics drain writes the sentinel
  // asynchronously, after this effect's first run, so depend on the nonce to catch it this launch.
  const pendingNonce = usePendingReportStore((s) => s.nonce);

  useEffect(() => {
    const pending = readPendingReport();
    if (pending && isPendingReportActionable(pending)) {
      ref.current?.present();
    } else if (pending) {
      clearPendingReport(); // too old, or from a build that is no longer installed
    }
  }, [pendingNonce]);

  const send = useCallback(async () => {
    setStatus("submitting");
    try {
      if (!clientKey.current) clientKey.current = generateClientKey();
      const logs = await buildLogAttachment({ category: "Crash" });
      await submitFeedback({
        type: Report.CRASH,
        message: note.trim() || undefined,
        attachments: [logs],
        clientKey: clientKey.current,
      });
      clearPendingReport();
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }, [note]);

  const dismiss = useCallback(() => {
    clearPendingReport();
    ref.current?.dismiss();
  }, []);

  const submitting = status === "submitting";

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={clearPendingReport}
      enablePanDownToClose={!submitting}
      enableDynamicSizing
      topInset={topInset}
      style={sheetSideMargins(insets, isRTL)}
      {...UNGROUPED_CONTENT}
      backdropComponent={DismissBackdrop}
      backgroundComponent={SheetBackground}
      handleComponent={SilentHandle}
      backgroundStyle={{
        backgroundColor: theme.backgroundSecondary?.val ?? theme.background?.val,
      }}
      handleIndicatorStyle={{
        backgroundColor: theme.typographySecondary?.val ?? theme.outline?.val,
      }}>
      {/* Scrolls when the body is taller than the room under the top inset. */}
      <BottomSheetScrollView
        testID={E2E_ID.CRASH_REPORT_PROMPT}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 4,
          paddingBottom: Math.max(insets.bottom, 16) + 8,
        }}>
        {status === "success" ? (
          <VStack gap="$3">
            <Text size="lg" fontWeight="700" color="$typography" textAlign="center">
              {t("feedback.success.title")}
            </Text>
            <Text size="sm" color="$typographySecondary" textAlign="center" lineHeight={20}>
              {t("feedback.success.body")}
            </Text>
            <SpokenStatus
              testID={CRASH_REPORT_STATUS_ID.SENT}
              message={t("feedback.success.body")}
            />
            <Button
              onPress={dismiss}
              width="100%"
              accessibilityRole="button"
              accessibilityLabel={t("feedback.success.done")}>
              <Button.Text>{t("feedback.success.done")}</Button.Text>
            </Button>
          </VStack>
        ) : (
          <VStack gap="$3">
            <Text size="lg" fontWeight="700" color="$typography" textAlign="center">
              {t("crashPrompt.title")}
            </Text>
            <Text size="sm" color="$typographySecondary" textAlign="center" lineHeight={20}>
              {t("crashPrompt.body")}
            </Text>

            <SheetInput
              variant="boxed"
              value={note}
              onChangeText={setNote}
              editable={!submitting}
              placeholder={t("crashPrompt.notePlaceholder")}
              multiline
              accessibilityLabel={t("crashPrompt.notePlaceholder")}
              style={{
                backgroundColor: theme.backgroundMuted?.val ?? theme.background?.val,
                minHeight: 72,
                fontSize: 15,
              }}
            />

            {offline ? (
              <HStack gap="$2" alignItems="center" justifyContent="center">
                <Icon as={WifiOff} size={16} color="$typographySecondary" />
                <Text size="sm" color="$typographySecondary">
                  {t("feedback.offline")}
                </Text>
              </HStack>
            ) : null}

            {status === "error" ? (
              <Text size="sm" color="$error" textAlign="center">
                {t("feedback.error")}
              </Text>
            ) : null}
            {/* Mounted before either status, so TalkBack hears each change. */}
            <SpokenStatus
              testID={CRASH_REPORT_STATUS_ID.OFFLINE}
              message={offline ? t("feedback.offline") : null}
            />
            <SpokenStatus
              testID={CRASH_REPORT_STATUS_ID.FAILED}
              message={status === "error" ? t("feedback.error") : null}
            />

            <Button
              onPress={send}
              width="100%"
              disabled={submitting || offline}
              accessibilityRole="button"
              accessibilityLabel={t(status === "error" ? "feedback.retry" : "crashPrompt.send")}>
              {submitting ? (
                <Button.Spinner />
              ) : (
                <Button.Text>
                  {t(status === "error" ? "feedback.retry" : "crashPrompt.send")}
                </Button.Text>
              )}
            </Button>

            <Pressable
              onPress={dismiss}
              disabled={submitting}
              minHeight={44}
              alignItems="center"
              justifyContent="center"
              opacity={submitting ? 0.5 : 1}
              accessibilityRole="button"
              accessibilityLabel={t("crashPrompt.dismiss")}>
              <Text size="sm" color="$typographySecondary">
                {t("crashPrompt.dismiss")}
              </Text>
            </Pressable>
          </VStack>
        )}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
};

export default CrashReportPrompt;

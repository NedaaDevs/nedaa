import { FC, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, BackHandler, Linking, Platform } from "react-native";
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
import { openComposer } from "react-native-email-link";
import * as MailComposer from "expo-mail-composer";
import * as Clipboard from "expo-clipboard";
import FontAwesome5 from "@expo/vector-icons/FontAwesome5";
import { useTheme } from "@/components/ui/theme-color";
import { Send, Share2, ClipboardCopy } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { Icon, MailIcon } from "@/components/ui/icon";
import { MessageToast } from "@/components/feedback";
import { SpokenStatus } from "@/components/ui/live-region";
import {
  REPORT_PROBLEM_STATUS_ID,
  REPORT_SUBMIT_STATUS,
  type ReportSubmitStatus,
} from "@/constants/ReportProblem";
import { AppLogger } from "@/utils/appLogger";
import { submitFeedback, generateClientKey, utf8ByteLength } from "@/services/feedback";
import { Report, Attachment, type ReportType, type OutgoingAttachment } from "@/types/feedback";

interface ReportProblemModalProps {
  isOpen: boolean;
  onClose: () => void;
  emailSubject: string;
  // Full report text (used for the email attachment, the shared .log file, and copy).
  getReportText: () => Promise<string>;
  // Short text summary (email body + WhatsApp/Telegram, which can't attach a file).
  getSummaryText: () => Promise<string>;
  // Base name for the generated .log file (e.g. "alarm", "audio", "report").
  baseName?: string;
  // `area` tag sent with a direct submission (e.g. "alarms", "athkar") — lets the
  // backend route the report without the user picking it manually.
  feedbackArea?: string;
  // Report type for a direct submission — "report a problem" is a bug by definition.
  feedbackType?: ReportType;
  // Deprecated/ignored — Copy now uses getReportText so the user's note is included.
  // Kept optional so existing callers that still pass it type-check.
  onCopy?: () => Promise<void> | void;
}

// One reusable "Report a problem" bottom sheet (alarm, athkar audio, app logs). The
// user describes the issue; the primary action submits directly to Nedaa's servers
// (same backend as Settings → Feedback). Other channels stay available below it:
// Email attaches the full .log + a summary body, "Share file" sends the .log via the
// OS sheet, WhatsApp/Telegram send the summary text (no file), Copy puts the full
// report on the clipboard.
const ReportProblemModal: FC<ReportProblemModalProps> = ({
  isOpen,
  onClose,
  emailSubject,
  getReportText,
  getSummaryText,
  baseName = "report",
  feedbackArea,
  feedbackType = Report.BUG,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const topInset = useSheetTopInset();
  const ref = useRef<BottomSheetModal>(null);
  const [description, setDescription] = useState("");
  const [submitStatus, setSubmitStatus] = useState<ReportSubmitStatus>(REPORT_SUBMIT_STATUS.IDLE);
  const submitting = submitStatus === REPORT_SUBMIT_STATUS.SUBMITTING;
  const sendLabel = t(
    submitting ? "settings.shareLogs.sending" : "settings.shareLogs.submitDirect"
  );
  const failure =
    submitStatus === REPORT_SUBMIT_STATUS.ERROR ? t("settings.shareLogs.submitFailed") : null;

  const whatsappNumber = process.env.EXPO_PUBLIC_WHATSAPP_NUMBER;
  const telegramUsername = process.env.EXPO_PUBLIC_TELEGRAM_USERNAME;
  const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;

  const hasPresented = useRef(false);
  useEffect(() => {
    if (isOpen) {
      hasPresented.current = true;
      ref.current?.present();
    } else if (hasPresented.current) {
      ref.current?.dismiss();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      ref.current?.dismiss();
      return true;
    });
    return () => sub.remove();
  }, [isOpen]);

  const handleDismiss = useCallback(() => {
    setDescription("");
    setSubmitStatus(REPORT_SUBMIT_STATUS.IDLE);
    onClose();
  }, [onClose]);

  // Build the full report and short summary, threading the user's note into both.
  const compose = async () => {
    const desc = description.trim();
    const [report, summary] = await Promise.all([getReportText(), getSummaryText()]);
    return {
      full: desc ? `User note:\n${desc}\n\n${report}` : report,
      sum: desc ? `${desc}\n\n${summary}` : summary,
    };
  };

  // Primary action: post straight to Nedaa's servers (same backend as Settings →
  // Feedback), skipping the OS share sheet entirely. Stays open on failure so the
  // user can retry or fall back to one of the channels below instead.
  const handleDirectSubmit = async () => {
    setSubmitStatus(REPORT_SUBMIT_STATUS.SUBMITTING);
    try {
      const { full, sum } = await compose();
      const attachment: OutgoingAttachment = {
        kind: Attachment.LOGS,
        mime: "text/plain",
        bytes: utf8ByteLength(full),
        body: full,
      };
      await submitFeedback({
        type: feedbackType,
        message: sum,
        area: feedbackArea,
        attachments: [attachment],
        clientKey: generateClientKey(),
      });
      setSubmitStatus(REPORT_SUBMIT_STATUS.IDLE);
      MessageToast.showSuccess(t("settings.shareLogs.submitted"));
      onClose();
    } catch (e) {
      console.error("Failed to submit report directly:", e);
      setSubmitStatus(REPORT_SUBMIT_STATUS.ERROR);
    }
  };

  const handleEmail = async () => {
    onClose();
    try {
      const { full, sum } = await compose();
      const uri = AppLogger.writeReport(full, baseName);
      if (await MailComposer.isAvailableAsync()) {
        await MailComposer.composeAsync({
          recipients: supportEmail ? [supportEmail] : undefined,
          subject: emailSubject,
          body: sum,
          attachments: [uri],
        });
      } else {
        // No mail account configured — open a mail link with the summary in the body.
        await openComposer({ to: supportEmail, subject: emailSubject, body: sum });
      }
    } catch (e) {
      console.error("Failed to compose email:", e);
    }
  };

  const handleShareFile = async () => {
    onClose();
    try {
      const { full } = await compose();
      await AppLogger.shareText(full, baseName);
    } catch (e) {
      console.error("Failed to share file:", e);
    }
  };

  const handleWhatsApp = async () => {
    if (!whatsappNumber) return;
    onClose();
    try {
      const { sum } = await compose();
      await Linking.openURL(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(sum)}`);
    } catch (e) {
      console.error("Failed to open WhatsApp:", e);
    }
  };

  const handleTelegram = async () => {
    if (!telegramUsername) return;
    onClose();
    try {
      const { sum } = await compose();
      await Linking.openURL(`https://t.me/${telegramUsername}?text=${encodeURIComponent(sum)}`);
    } catch (e) {
      console.error("Failed to open Telegram:", e);
    }
  };

  const handleCopy = async () => {
    onClose();
    try {
      const { full } = await compose();
      await Clipboard.setStringAsync(full);
      MessageToast.showSuccess(t("settings.shareLogs.copied"));
    } catch (e) {
      console.error("Failed to copy report:", e);
    }
  };

  const row = (label: string, icon: ReactNode, onPress: () => void) => (
    <Pressable
      minHeight={52}
      paddingHorizontal="$3"
      borderRadius="$4"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <HStack alignItems="center" width="100%" gap="$3">
        {icon}
        <Text size="md" color="$typography">
          {label}
        </Text>
      </HStack>
    </Pressable>
  );

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={handleDismiss}
      enablePanDownToClose
      enableDynamicSizing
      topInset={topInset}
      style={sheetSideMargins(insets, isRTL)}
      {...UNGROUPED_CONTENT}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      backdropComponent={DismissBackdrop}
      backgroundComponent={SheetBackground}
      handleComponent={SilentHandle}
      backgroundStyle={{ backgroundColor: theme.backgroundSecondary?.val ?? theme.background?.val }}
      handleIndicatorStyle={{
        backgroundColor: theme.typographySecondary?.val ?? theme.outline?.val,
      }}>
      {/* Scrolls when the body is taller than the room under the top inset. */}
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: Math.max(insets.bottom, 16) + 8,
        }}>
        <VStack gap="$3">
          <Text size="lg" fontWeight="700" color="$typography" textAlign="center">
            {t("settings.shareLogs.label")}
          </Text>
          <Text size="sm" color="$typographySecondary" textAlign="center" lineHeight={20}>
            {t("settings.shareLogs.hint")}
          </Text>

          <SheetInput
            variant="boxed"
            value={description}
            onChangeText={setDescription}
            placeholder={t("settings.shareLogs.describe")}
            multiline
            style={{ borderColor: theme.outline?.val, fontSize: 15 }}
          />

          <Pressable
            minHeight={52}
            paddingHorizontal="$4"
            borderRadius="$4"
            backgroundColor="$accent"
            alignItems="center"
            justifyContent="center"
            opacity={submitting ? 0.7 : 1}
            onPress={submitting ? undefined : handleDirectSubmit}
            accessibilityRole="button"
            accessibilityLabel={sendLabel}
            accessibilityState={{ disabled: submitting }}>
            <HStack alignItems="center" gap="$2">
              {submitting ? (
                <ActivityIndicator size="small" color={theme.bg?.val} />
              ) : (
                <Icon as={Send} size="lg" color="$bg" />
              )}
              <Text
                size="md"
                fontWeight="700"
                color="$bg"
                textAlign="center"
                // Balance the Android-only paddingEnd the Text component adds for
                // Arabic glyph measurement, so the label stays centered in this row.
                style={Platform.OS === "android" ? { paddingStart: 8 } : undefined}>
                {sendLabel}
              </Text>
            </HStack>
          </Pressable>

          {failure !== null && (
            <Text size="xs" color="$error" textAlign="center">
              {failure}
            </Text>
          )}
          {/* Mounted before the send, so TalkBack hears each change. */}
          <SpokenStatus
            testID={REPORT_PROBLEM_STATUS_ID}
            message={submitting ? sendLabel : failure}
          />

          <Text size="xs" color="$typographySecondary" textAlign="center">
            {t("settings.shareLogs.orShareVia")}
          </Text>

          <VStack gap="$1">
            {row(
              t("alarm.report.email"),
              <Icon as={MailIcon} size="xl" color="$accent" />,
              handleEmail
            )}
            {row(
              t("settings.shareLogs.share"),
              <Icon as={Share2} size="xl" color="$accent" />,
              handleShareFile
            )}
            {whatsappNumber
              ? row(
                  t("alarm.report.whatsapp"),
                  <FontAwesome5 name="whatsapp" size={24} color="#25D366" />,
                  handleWhatsApp
                )
              : null}
            {telegramUsername
              ? row(
                  t("alarm.report.telegram"),
                  <FontAwesome5 name="telegram-plane" size={24} color={theme.typography?.val} />,
                  handleTelegram
                )
              : null}
            {row(
              t("alarm.report.copyToClipboard"),
              <Icon as={ClipboardCopy} size="xl" color="$typographySecondary" />,
              handleCopy
            )}
          </VStack>
        </VStack>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
};

export default ReportProblemModal;

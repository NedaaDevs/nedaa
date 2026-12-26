import { useEffect, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  type TextInputInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { router, useLocalSearchParams } from "expo-router";
import { Bug, Lightbulb, MessageCircle, ImagePlus, Share2, X } from "lucide-react-native";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { ErrorLine } from "@/components/ui/error-line";
import { HStack } from "@/components/ui/hstack";
import { IconTile } from "@/components/ui/icon-tile";
import { Input } from "@/components/ui/input";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Select } from "@/components/ui/select";
import {
  ScreenSky,
  SkyOccluder,
  SkyScrollView,
  SkyStaticView,
} from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { StickyActionBar } from "@/components/ui/sticky-action-bar";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ChoiceChips } from "@/components/report/ChoiceChips";
import { LogPreview } from "@/components/report/LogPreview";
import { ReportContents } from "@/components/report/ReportContents";
import { ALARM_ISSUE_LABEL_KEY } from "@/constants/AlarmHub";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  FEEDBACK_AREA,
  FEEDBACK_AREA_KEY,
  FEEDBACK_AREA_UNSET,
  FEEDBACK_IMAGE_PICK,
  FEEDBACK_KIND,
  FEEDBACK_SCREENSHOT_ID,
  FEEDBACK_KIND_COPY,
  FEEDBACK_STATUS_ID,
  parseFeedbackArea,
  type FeedbackKind,
} from "@/constants/Feedback";
import { FEEDBACK_SEND_SOURCE } from "@/constants/logEvents/feedback";
import { STATE_PANEL_KIND, STATE_PANEL_VARIANT } from "@/constants/StatePanel";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { useRTL } from "@/contexts/RTLContext";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { PlatformType } from "@/enums/app";
import { useIsOffline } from "@/hooks/useIsOffline";
import { useKeyboardShown } from "@/hooks/useKeyboardShown";
import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import {
  buildLogAttachment,
  generateClientKey,
  pickImageAttachment,
  readFeedbackImageSize,
  shareLogAttachment,
  submitFeedback,
} from "@/services/feedback";
import { buildAreaSection } from "@/services/reportSections";
import { useFeedbackDraftStore } from "@/stores/feedbackDraft";
import { SEND_STATUS, type OutgoingAttachment, type SendStatus } from "@/types/feedback";
import { ISSUE_CATEGORIES } from "@/utils/alarmReport";
import { logFeedbackSendFailure } from "@/utils/feedbackLog";
import { formatFileSizeLocale } from "@/utils/number";

const KIND_ICON = {
  [FEEDBACK_KIND.BUG]: Bug,
  [FEEDBACK_KIND.FEATURE]: Lightbulb,
  [FEEDBACK_KIND.OTHER]: MessageCircle,
} as const;

const IMAGE_PICK_ERROR_KEY = {
  [FEEDBACK_IMAGE_PICK.REJECTED_TOO_LARGE]: "feedback.image.tooLarge",
  [FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED]: "feedback.image.unsupported",
} as const;

type Receipt = { id: string; kind: FeedbackKind; contact: string };

const FeedbackScreen = () => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const keyboardVisible = useKeyboardShown();
  const { type: presetType, area: presetArea } = useLocalSearchParams<{
    type?: string;
    area?: string;
  }>();
  const hydrated = usePersistHydrated(useFeedbackDraftStore.persist);
  const {
    draft,
    imageDropCount,
    setImage,
    seedPreset,
    selectKind,
    selectArea,
    updateDraft,
    clearSentDraft,
  } = useFeedbackDraftStore();
  const { kind, area, alarmIssue, message, contact, includeLog, image } = draft;
  const bug = kind === FEEDBACK_KIND.BUG;
  const logsAttached = bug && includeLog;
  const aboutAlarms = bug && area === FEEDBACK_AREA.ALARMS;
  const aboutAthkar = bug && area === FEEDBACK_AREA.ATHKAR;

  useEffect(() => {
    if (hydrated) seedPreset(presetType, presetArea);
  }, [hydrated, presetType, presetArea, seedPreset]);

  const [picking, setPicking] = useState(false);
  const [imagePickError, setImagePickError] = useState<keyof typeof IMAGE_PICK_ERROR_KEY>();
  const pickInFlight = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const [needsText, setNeedsText] = useState(false);
  const [status, setStatus] = useState<SendStatus>(SEND_STATUS.IDLE);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewBody, setPreviewBody] = useState<string>();
  const [previewFailed, setPreviewFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const previewRequest = useRef(0);
  const input = useRef<TextInputInstance>(null);
  const sendInFlight = useRef(false);
  const shareInFlight = useRef(false);
  const clientKey = useRef<string | null>(null);
  const pendingLog = useRef<{
    area: typeof area;
    issue: typeof alarmIssue;
    attachment: Promise<OutgoingAttachment>;
  } | null>(null);

  const submitting = status === SEND_STATUS.SUBMITTING;
  const failed = status === SEND_STATUS.ERROR;
  const canShare = offline && logsAttached;
  const showForm = hydrated && kind !== null && !choosing;
  const copy = kind ? FEEDBACK_KIND_COPY[kind] : null;
  const offlineNote = offline && showForm ? t("feedback.offlineKept") : null;

  const markEdited = () => {
    clientKey.current = null;
    if (failed) setStatus(SEND_STATUS.IDLE);
    if (shareFailed) setShareFailed(false);
  };

  const dropImage = () => {
    setImage(undefined, true);
    markEdited();
  };

  useEffect(() => {
    if (hydrated && image && readFeedbackImageSize(image.body.uri) !== image.bytes) {
      setImage(undefined, true);
      clientKey.current = null;
    }
  }, [hydrated, image, setImage]);

  const addImage = async () => {
    if (
      pickInFlight.current ||
      sendInFlight.current ||
      useFeedbackDraftStore.getState().draft.image
    )
      return;
    pickInFlight.current = true;
    setPicking(true);
    setImagePickError(undefined);
    try {
      const selected = await pickImageAttachment();
      if (selected.status === FEEDBACK_IMAGE_PICK.PICKED) {
        setImage(selected.image);
        markEdited();
      } else if (selected.status !== FEEDBACK_IMAGE_PICK.CANCELLED) {
        setImagePickError(selected.status);
      }
    } catch {
      setImagePickError(FEEDBACK_IMAGE_PICK.REJECTED_UNSUPPORTED);
    } finally {
      pickInFlight.current = false;
      setPicking(false);
    }
  };

  const buildLogs = async (description?: string) =>
    buildLogAttachment({
      category: FEEDBACK_KIND.BUG,
      description,
      preface: await buildAreaSection(area, aboutAlarms ? alarmIssue : undefined),
    });

  const getLogs = () => {
    const cached = pendingLog.current;
    if (cached && cached.area === area && cached.issue === alarmIssue) return cached.attachment;

    const attachment = buildLogs().catch((error) => {
      if (pendingLog.current?.attachment === attachment) pendingLog.current = null;
      throw error;
    });
    pendingLog.current = { area, issue: alarmIssue, attachment };
    return attachment;
  };

  const loadPreview = () => {
    const request = ++previewRequest.current;
    setPreviewFailed(false);
    if (!logsAttached) return;
    void getLogs()
      .then(({ body }) => {
        if (request !== previewRequest.current) return;
        if (typeof body === "string") setPreviewBody(body);
        else setPreviewFailed(true);
      })
      .catch(() => {
        if (request === previewRequest.current) setPreviewFailed(true);
      });
  };

  const onSend = async () => {
    if (!kind || offline || sendInFlight.current || pickInFlight.current) return;
    if (image && readFeedbackImageSize(image.body.uri) !== image.bytes) {
      dropImage();
      return;
    }
    if (!message.trim() && !logsAttached) {
      setNeedsText(true);
      input.current?.focus();
      return;
    }

    sendInFlight.current = true;
    const key = clientKey.current ?? generateClientKey();
    clientKey.current = key;
    setStatus(SEND_STATUS.SUBMITTING);
    Keyboard.dismiss();

    const send = async () =>
      submitFeedback({
        type: kind,
        message,
        contact,
        area: bug ? area : undefined,
        attachments: [...(logsAttached ? [await getLogs()] : []), ...(image ? [image] : [])],
        clientKey: key,
      });

    await send()
      .then(({ id }) => {
        clearSentDraft(draft);
        setReceipt({ id, kind, contact: contact.trim() });
        setStatus(SEND_STATUS.SUCCESS);
      })
      .catch(() => {
        logFeedbackSendFailure(FEEDBACK_SEND_SOURCE.SETTINGS);
        setStatus(SEND_STATUS.ERROR);
      });
    sendInFlight.current = false;
  };

  const shareOffline = async () => {
    if (!canShare || shareInFlight.current) return;
    shareInFlight.current = true;
    setSharing(true);
    setShareFailed(false);
    await buildLogs(message.trim() || undefined)
      .then(shareLogAttachment)
      .catch(() => setShareFailed(true));
    shareInFlight.current = false;
    setSharing(false);
  };

  const shareAction = canShare ? (
    <Button
      intent="link"
      alignSelf="center"
      onPress={shareOffline}
      disabled={sharing}
      accessibilityRole="button"
      accessibilityLabel={t("feedback.offlineShare")}
      accessibilityState={{ disabled: sharing }}>
      <Button.Icon as={Share2} />
      <Button.Text>{t("feedback.offlineShare")}</Button.Text>
    </Button>
  ) : undefined;

  const kindLabel = t("feedback.kind.label");
  const closePreview = () => {
    previewRequest.current += 1;
    setPreviewOpen(false);
  };
  const previewLabel = t("report.seeContents");

  return (
    <ScreenSky>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === PlatformType.IOS ? "padding" : undefined}>
        <SkyStaticView paddingTop={insets.top}>
          <SkyOccluder column>
            <ScreenHeader
              title={t("feedback.title")}
              back={
                receipt
                  ? { to: BACK_DESTINATION.SETTINGS }
                  : { fallback: BACK_DESTINATION.SETTINGS }
              }
            />
          </SkyOccluder>
          <BelowFixedBar>
            <SkyScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={receipt ? styles.center : undefined}>
              <SkyOccluder column>
                <ScreenContent paddingVertical="$section" gap="$section">
                  {receipt ? (
                    <VStack alignItems="center" gap="$stack">
                      <StatePanel
                        kind={STATE_PANEL_KIND.SUCCESS}
                        variant={STATE_PANEL_VARIANT.FLAT}
                        title={t("feedback.success.title")}
                        body={t(FEEDBACK_KIND_COPY[receipt.kind].success)}
                      />
                      {receipt.contact ? (
                        <Text size="sm" color="$muted" textAlign="center">
                          {t("feedback.success.reply", { contact: receipt.contact })}
                        </Text>
                      ) : null}
                      <Text size="xs" color="$muted" selectable>
                        {t("feedback.success.reference", { id: receipt.id })}
                      </Text>
                    </VStack>
                  ) : showForm && kind && copy ? (
                    <>
                      <ListGroup>
                        <HStack
                          minHeight="$target"
                          alignItems="center"
                          gap="$3"
                          paddingHorizontal="$3">
                          <IconTile icon={KIND_ICON[kind]} />
                          <Text size="md" bold flex={1}>
                            {t(copy.title)}
                          </Text>
                          <Button
                            intent="link"
                            tone="accent"
                            minWidth="$target"
                            onPress={() => setChoosing(true)}
                            disabled={submitting}
                            accessibilityRole="button"
                            accessibilityLabel={t("feedback.kind.change")}
                            accessibilityState={{ disabled: submitting }}>
                            <Button.Text>{t("feedback.kind.change")}</Button.Text>
                          </Button>
                        </HStack>
                      </ListGroup>

                      <VStack gap="$2">
                        <Text size="sm" bold>
                          {t("feedback.messageLabel")}
                        </Text>
                        <Input
                          ref={input}
                          value={message}
                          multiline
                          disabled={submitting}
                          onChangeText={(value) => {
                            updateDraft({ message: value });
                            if (value.trim()) setNeedsText(false);
                            markEdited();
                          }}
                          placeholder={t(copy.placeholder)}
                          minHeight={120}
                          paddingTop="$3"
                          textAlignVertical="top"
                          maxLength={4000}
                          invalid={needsText}
                          accessibilityLabel={t("feedback.messageLabel")}
                        />
                        {needsText ? (
                          <ErrorLine message={t("feedback.needsText")} announce />
                        ) : null}
                        {copy.example ? (
                          <Text size="xs" color="$muted">
                            {t(copy.example)}
                          </Text>
                        ) : null}
                        {image ? (
                          <HStack gap="$3" alignItems="center">
                            <Box
                              width="$target"
                              height="$target"
                              borderRadius="$control"
                              overflow="hidden">
                              <Image
                                testID={FEEDBACK_SCREENSHOT_ID}
                                source={image.body}
                                style={styles.thumbnail}
                                accessible={false}
                                onError={() => {
                                  if (useFeedbackDraftStore.getState().draft.image === image)
                                    dropImage();
                                }}
                              />
                            </Box>
                            <Text size="sm" color="$muted" flex={1}>
                              {formatFileSizeLocale(image.bytes, t)}
                            </Text>
                            <Button
                              intent="link"
                              minHeight="$target"
                              minWidth="$target"
                              disabled={submitting}
                              onPress={() => {
                                setImage();
                                markEdited();
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={t("a11y.feedback.removeImage")}
                              accessibilityState={{ disabled: submitting }}>
                              <Button.Icon as={X} />
                              <Button.Text>{t("feedback.image.remove")}</Button.Text>
                            </Button>
                          </HStack>
                        ) : (
                          <Button
                            intent="link"
                            alignSelf="flex-start"
                            minHeight="$target"
                            disabled={submitting || picking}
                            onPress={addImage}
                            accessibilityRole="button"
                            accessibilityLabel={t("feedback.image.add")}
                            accessibilityState={{ disabled: submitting || picking }}>
                            <Button.Icon as={ImagePlus} />
                            <Button.Text>{t("feedback.image.add")}</Button.Text>
                          </Button>
                        )}
                        {imagePickError ? (
                          <ErrorLine message={t(IMAGE_PICK_ERROR_KEY[imagePickError])} announce />
                        ) : null}
                        {imageDropCount > 0 ? (
                          <ErrorLine
                            key={imageDropCount}
                            message={t("feedback.imageDropped")}
                            announce
                          />
                        ) : null}
                      </VStack>

                      {bug ? (
                        <ListGroup>
                          <Select
                            groupedRow
                            accessibilityLabel={t("feedback.area.question")}
                            selectedValue={area ?? FEEDBACK_AREA_UNSET}
                            items={[
                              { value: FEEDBACK_AREA_UNSET, label: t("common.optional") },
                              ...Object.values(FEEDBACK_AREA).map((value) => ({
                                value,
                                label: t(FEEDBACK_AREA_KEY[value]),
                              })),
                            ]}
                            disabled={submitting}
                            onValueChange={(value) => {
                              selectArea(parseFeedbackArea(value));
                              markEdited();
                            }}
                          />
                          {aboutAlarms ? (
                            <VStack padding="$3">
                              <ChoiceChips
                                labelKey="feedback.alarmIssue.label"
                                items={ISSUE_CATEGORIES}
                                itemKeys={ALARM_ISSUE_LABEL_KEY}
                                hintKey="a11y.feedback.clearIssueHint"
                                value={alarmIssue}
                                disabled={submitting}
                                onChange={(value) => {
                                  updateDraft({ alarmIssue: value });
                                  markEdited();
                                }}
                              />
                            </VStack>
                          ) : null}
                        </ListGroup>
                      ) : null}

                      <VStack gap="$2">
                        <Text size="sm" bold>
                          {t("feedback.reply.label")}
                        </Text>
                        <Input
                          value={contact}
                          disabled={submitting}
                          onChangeText={(value) => {
                            updateDraft({ contact: value });
                            markEdited();
                          }}
                          placeholder={t("feedback.contactPlaceholder")}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="email-address"
                          writingDirection={contact ? "ltr" : undefined}
                          textAlign={contact || !isRTL ? "left" : "right"}
                          maxLength={256}
                          accessibilityLabel={t("feedback.reply.label")}
                        />
                        <Text size="xs" color="$muted">
                          {t("feedback.reply.hint")}
                        </Text>
                      </VStack>

                      <ReportContents
                        compact
                        log={logsAttached}
                        note={!bug}
                        alarm={logsAttached && aboutAlarms}
                        athkar={logsAttached && aboutAthkar}
                        logControl={
                          bug
                            ? {
                                disabled: submitting,
                                onChange: (value) => {
                                  updateDraft({ includeLog: value });
                                  if (value) setNeedsText(false);
                                  markEdited();
                                },
                              }
                            : undefined
                        }
                        previewOpen={previewOpen}
                        onSeeContents={
                          bug
                            ? () => {
                                Keyboard.dismiss();
                                setPreviewBody(undefined);
                                setPreviewOpen(true);
                                loadPreview();
                              }
                            : undefined
                        }
                      />
                      {failed && !offline ? (
                        <ErrorLine message={t("feedback.sendFailed")} announce />
                      ) : null}
                      {shareFailed ? (
                        <ErrorLine message={t("feedback.shareError")} announce />
                      ) : null}
                      <SpokenStatus testID={FEEDBACK_STATUS_ID.OFFLINE} message={offlineNote} />
                    </>
                  ) : hydrated ? (
                    <VStack gap="$2">
                      <Text size="md" bold>
                        {kindLabel}
                      </Text>
                      <ChoiceGroup label={kindLabel} variant={LIST_ROW_VARIANT.GROUPED}>
                        {Object.values(FEEDBACK_KIND).map((value) => (
                          <ChoiceRow
                            key={value}
                            title={t(FEEDBACK_KIND_COPY[value].title)}
                            subtitle={t(FEEDBACK_KIND_COPY[value].body)}
                            selected={kind === value}
                            leading={<IconTile icon={KIND_ICON[value]} />}
                            onPress={() => {
                              selectKind(value);
                              setChoosing(false);
                              if (kind !== value) {
                                setNeedsText(false);
                                markEdited();
                              }
                            }}
                          />
                        ))}
                      </ChoiceGroup>
                    </VStack>
                  ) : null}
                </ScreenContent>
              </SkyOccluder>
            </SkyScrollView>
          </BelowFixedBar>

          {receipt ? (
            <StickyActionBar
              state={STICKY_ACTION_STATE.READY}
              label={t("feedback.success.done")}
              busyStatus=""
              onPress={() => router.dismissTo(BACK_DESTINATION.SETTINGS.href)}
            />
          ) : showForm ? (
            <StickyActionBar
              state={
                submitting
                  ? STICKY_ACTION_STATE.BUSY
                  : offline || picking
                    ? STICKY_ACTION_STATE.DISABLED
                    : STICKY_ACTION_STATE.READY
              }
              label={t(!offline && failed ? "feedback.retry" : "feedback.send")}
              busyStatus={t("feedback.sending")}
              note={offlineNote ?? undefined}
              secondaryAction={shareAction}
              keyboardVisible={keyboardVisible}
              onPress={onSend}
            />
          ) : null}
        </SkyStaticView>
      </KeyboardAvoidingView>

      <Actionsheet isOpen={previewOpen} onClose={closePreview}>
        <ActionsheetContent>
          <VStack gap="$group">
            <HStack alignItems="center" justifyContent="space-between" gap="$stack">
              <ActionsheetTitle>
                <Text size="xl" bold>
                  {previewLabel}
                </Text>
              </ActionsheetTitle>
              <ActionsheetCloseButton onPress={closePreview} />
            </HStack>
            <ReportContents
              log={logsAttached}
              alarm={logsAttached && aboutAlarms}
              athkar={logsAttached && aboutAthkar}
            />
            {previewFailed ? (
              <Button
                intent="link"
                onPress={loadPreview}
                accessibilityRole="button"
                accessibilityLabel={t("feedback.retry")}>
                <Button.Text>{t("feedback.retry")}</Button.Text>
              </Button>
            ) : null}
            {logsAttached && previewBody === undefined && !previewFailed ? (
              <Text size="sm" color="$muted">
                {t("common.loading")}
              </Text>
            ) : null}
            <LogPreview body={logsAttached ? previewBody : undefined} expanded />
          </VStack>
        </ActionsheetContent>
      </Actionsheet>
    </ScreenSky>
  );
};

const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  thumbnail: { width: "100%", height: "100%" },
  center: { flexGrow: 1, justifyContent: "center" },
});

export default FeedbackScreen;

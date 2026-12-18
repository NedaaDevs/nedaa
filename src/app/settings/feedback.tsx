import { useCallback, useEffect, useRef, useState } from "react";
import { Image } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { router, useLocalSearchParams } from "expo-router";

import {
  AlertTriangle,
  Bug,
  Lightbulb,
  MessageCircle,
  FileText,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  X,
  WifiOff,
  Share2,
} from "lucide-react-native";

import {
  ScreenSky,
  SkyOccluder,
  SkyScrollView,
  SkyStaticView,
} from "@/components/ui/sky-background";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { ALARM_ISSUE_LABEL_KEY } from "@/constants/AlarmHub";
import { FEEDBACK_AREA, FEEDBACK_STATUS_ID, type FeedbackArea } from "@/constants/Feedback";
import { FEEDBACK_SEND_SOURCE } from "@/constants/logEvents/feedback";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Box } from "@/components/ui/box";
import { Text } from "@/components/ui/text";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Pressable } from "@/components/ui/pressable";
import { SpokenStatus } from "@/components/ui/live-region";

import {
  submitFeedback,
  buildLogAttachment,
  pickImageAttachment,
  generateClientKey,
  shareLogAttachment,
} from "@/services/feedback";
import { buildAreaSection } from "@/services/reportSections";
import { useFeedbackDraftStore } from "@/stores/feedbackDraft";
import { ChoiceChips } from "@/components/report/ChoiceChips";
import { LogPreview } from "@/components/report/LogPreview";
import { ReportContents } from "@/components/report/ReportContents";
import { useIsOffline } from "@/hooks/useIsOffline";
import {
  Report,
  SEND_STATUS,
  type OutgoingAttachment,
  type ReportType,
  type SendStatus,
} from "@/types/feedback";
import { ISSUE_CATEGORIES, type IssueCategory } from "@/utils/alarmReport";
import { formatFileSizeLocale } from "@/utils/number";
import { logFeedbackSendFailure } from "@/utils/feedbackLog";

const TYPES: { type: ReportType; icon: typeof Bug; labelKey: string }[] = [
  { type: Report.CRASH, icon: AlertTriangle, labelKey: "feedback.type.crash" },
  { type: Report.BUG, icon: Bug, labelKey: "feedback.type.bug" },
  { type: Report.FEATURE, icon: Lightbulb, labelKey: "feedback.type.feature" },
  { type: Report.OTHER, icon: MessageCircle, labelKey: "feedback.type.other" },
];

const AREAS = Object.values(FEEDBACK_AREA);

const AREA_KEY: Record<FeedbackArea, string> = {
  [FEEDBACK_AREA.ALARMS]: "feedback.area.alarms",
  [FEEDBACK_AREA.PRAYER_TIMES]: "feedback.area.prayerTimes",
  [FEEDBACK_AREA.QIBLA]: "feedback.area.qibla",
  [FEEDBACK_AREA.ATHKAR]: "feedback.area.athkar",
  [FEEDBACK_AREA.QURAN]: "feedback.area.quran",
  [FEEDBACK_AREA.WIDGETS]: "feedback.area.widgets",
  [FEEDBACK_AREA.UMRAH]: "feedback.area.umrah",
  [FEEDBACK_AREA.OTHER]: "feedback.area.other",
};

const logsDefaultFor = (type: ReportType | null): boolean =>
  type === Report.CRASH || type === Report.BUG;

const isReportType = (value: unknown): value is ReportType =>
  Object.values<unknown>(Report).includes(value);
const isArea = (value: unknown): value is FeedbackArea => AREAS.includes(value as FeedbackArea);

/** The log bundle built for one choice of type, area and alarm issue. */
type BuiltLog = { key: string; attachment: OutgoingAttachment };

const FeedbackScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const offline = useIsOffline();
  // An entry point may open the form on a type and an area.
  const params = useLocalSearchParams<{ type?: string; area?: string }>();

  const [type, setType] = useState<ReportType | null>(() =>
    isReportType(params.type) ? params.type : null
  );
  const draft = useFeedbackDraftStore((state) => state.draft);
  const { message, contact } = draft;
  const setMessage = useFeedbackDraftStore((state) => state.setMessage);
  const setContact = useFeedbackDraftStore((state) => state.setContact);
  const clearSentDraft = useFeedbackDraftStore((state) => state.clearSentDraft);
  const [area, setArea] = useState<FeedbackArea | undefined>(() =>
    isArea(params.area) ? params.area : undefined
  );
  const [alarmIssue, setAlarmIssue] = useState<IssueCategory | undefined>(undefined);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [logsRemoved, setLogsRemoved] = useState(() => !logsDefaultFor(type));
  const [builtLog, setBuiltLog] = useState<BuiltLog | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  // Set at once, so a second tap before the render starts no second share.
  const sharingRef = useRef(false);

  const [image, setImage] = useState<OutgoingAttachment | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const [status, setStatus] = useState<SendStatus>(SEND_STATUS.IDLE);
  const [progress, setProgress] = useState(0);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const clientKey = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const supportsLogs = logsDefaultFor(type);
  const logsAttached = supportsLogs && !logsRemoved;
  const aboutAlarms = supportsLogs && area === FEEDBACK_AREA.ALARMS;
  const aboutAthkar = supportsLogs && area === FEEDBACK_AREA.ATHKAR;
  const issue = aboutAlarms ? alarmIssue : undefined;

  // The bundle with the area's own section first; a changed choice builds anew.
  const buildLogs = useCallback(
    async (description?: string) =>
      buildLogAttachment({
        category: type ?? "App",
        description,
        preface: await buildAreaSection(area, issue),
      }),
    [type, area, issue]
  );
  const logKey = `${type}|${area}|${issue}`;
  const logAttachment = builtLog?.key === logKey ? builtLog.attachment : null;

  // Prepare the log bundle in the background so its size is shown before Send.
  useEffect(() => {
    if (!logsAttached) return;
    let stale = false;
    buildLogs()
      .then((attachment) => {
        if (!stale) setBuiltLog({ key: logKey, attachment });
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [logsAttached, buildLogs, logKey]);

  // Any edit starts a fresh operation (new client key) and clears a prior error. Ignored while a
  // submit is in flight so a failed retry keeps deduping on the same key.
  const markEdited = useCallback(() => {
    if (submittingRef.current) return;
    clientKey.current = null;
    setStatus((s) => (s === SEND_STATUS.ERROR ? SEND_STATUS.IDLE : s));
    setShareFailed(false);
  }, []);

  const selectType = useCallback(
    (next: ReportType) => {
      setType(next);
      setLogsRemoved(!logsDefaultFor(next));
      markEdited();
    },
    [markEdited]
  );

  const onPickImage = useCallback(async () => {
    setImageError(null);
    const res = await pickImageAttachment();
    if (res.ok) {
      setImage(res.attachment);
      markEdited();
    } else if (res.reason === "tooLarge") {
      setImageError(t("feedback.image.tooLarge"));
    } else if (res.reason === "unsupported") {
      setImageError(t("feedback.image.unsupported"));
    }
  }, [markEdited, t]);

  const onSend = useCallback(async () => {
    if (!type) return;
    if (!clientKey.current) clientKey.current = generateClientKey();
    const key = clientKey.current;
    submittingRef.current = true;
    setStatus(SEND_STATUS.SUBMITTING);
    setShareFailed(false);
    setProgress(0);
    const send = async () => {
      const logs = logsAttached ? [logAttachment ?? (await buildLogs())] : [];
      const attachments = image ? [...logs, image] : logs;
      return submitFeedback({ type, ...draft, area, attachments, clientKey: key }, setProgress);
    };
    // A chain, not a try: the React Compiler cannot lower a try that holds a
    // `finally` or a `??`, and skips the whole screen.
    await send()
      .then((receipt) => {
        clearSentDraft(draft);
        setReceiptId(receipt.id);
        setStatus(SEND_STATUS.SUCCESS);
      })
      .catch(() => {
        logFeedbackSendFailure(FEEDBACK_SEND_SOURCE.SETTINGS);
        setStatus(SEND_STATUS.ERROR);
      });
    submittingRef.current = false;
  }, [type, logsAttached, logAttachment, buildLogs, image, draft, area, clearSentDraft]);

  // Offline, the same report goes as a file the person shares themselves.
  const onShareOffline = useCallback(async () => {
    if (sharingRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    setShareFailed(false);
    await buildLogs(message.trim() || undefined)
      .then(shareLogAttachment)
      .catch(() => setShareFailed(true));
    sharingRef.current = false;
    setSharing(false);
  }, [buildLogs, message]);

  const enter = (i: number) => (reduceMotion ? undefined : FadeInDown.duration(320).delay(i * 55));

  if (status === SEND_STATUS.SUCCESS) {
    return (
      <ScreenSky>
        <SkyStaticView paddingTop={insets.top}>
          <SkyOccluder column>
            <ScreenHeader
              title={t("feedback.title")}
              back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
            />
          </SkyOccluder>
          <VStack flex={1} justifyContent="center">
            <SkyOccluder column>
              <ScreenContent paddingVertical="$4" gap="$4" alignItems="center">
                <VStack
                  width={56}
                  height={56}
                  borderRadius={28}
                  backgroundColor="$backgroundMuted"
                  alignItems="center"
                  justifyContent="center">
                  <Icon as={Check} size={28} color="$accentPrimary" />
                </VStack>
                <Text size="lg" fontWeight="700" color="$typography" textAlign="center">
                  {t("feedback.success.title")}
                </Text>
                <Text size="sm" color="$mutedSky" textAlign="center" lineHeight={20}>
                  {t("feedback.success.body")}
                </Text>
                <SpokenStatus
                  testID={FEEDBACK_STATUS_ID.SENT}
                  message={t("feedback.success.body")}
                />
                {receiptId ? (
                  <Text size="xs" color="$mutedSky" selectable>
                    {t("feedback.success.reference", { id: receiptId })}
                  </Text>
                ) : null}
                <Button
                  intent="outline"
                  width="100%"
                  onPress={() => router.back()}
                  accessibilityRole="button"
                  accessibilityLabel={t("feedback.success.done")}>
                  <Button.Text>{t("feedback.success.done")}</Button.Text>
                </Button>
              </ScreenContent>
            </SkyOccluder>
          </VStack>
        </SkyStaticView>
      </ScreenSky>
    );
  }

  const submitting = status === SEND_STATUS.SUBMITTING;
  // A failed share is said in its own words; nothing was being sent.
  const errorText = shareFailed
    ? t("feedback.shareError")
    : status === SEND_STATUS.ERROR
      ? t("feedback.error")
      : null;

  // A bug or crash shows the area in view: it decides what the report carries.
  const areaPicker = (
    <ChoiceChips
      labelKey="feedback.area.label"
      items={AREAS}
      itemKeys={AREA_KEY}
      hintKey="a11y.feedback.clearAreaHint"
      value={area}
      onChange={(next) => {
        setArea(next);
        markEdited();
      }}
      disabled={submitting}
    />
  );

  const alarmQuestion = (
    <ChoiceChips
      labelKey="feedback.alarmIssue.label"
      items={ISSUE_CATEGORIES}
      itemKeys={ALARM_ISSUE_LABEL_KEY}
      hintKey="a11y.feedback.clearIssueHint"
      value={alarmIssue}
      onChange={(next) => {
        setAlarmIssue(next);
        markEdited();
      }}
      disabled={submitting}
    />
  );

  return (
    <ScreenSky>
      <SkyScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: 40 }}>
        <SkyOccluder column>
          <ScreenHeader
            title={t("feedback.title")}
            back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
          />
        </SkyOccluder>
        <SkyOccluder column>
          <ScreenContent paddingVertical="$4" gap="$5">
            <Animated.View entering={enter(0)}>
              <Text size="sm" color="$mutedSky" lineHeight={20}>
                {t("feedback.intro")}
              </Text>
            </Animated.View>

            {/* Type */}
            <Animated.View entering={enter(1)}>
              <VStack gap="$2">
                <Text size="sm" fontWeight="600" color="$typography">
                  {t("feedback.typeLabel")}
                </Text>
                <HStack
                  gap="$2"
                  flexWrap="wrap"
                  accessibilityRole="radiogroup"
                  accessibilityLabel={t("feedback.typeLabel")}>
                  {TYPES.map(({ type: value, icon, labelKey }) => {
                    const selected = type === value;
                    return (
                      <Pressable
                        key={value}
                        onPress={() => selectType(value)}
                        disabled={submitting}
                        flexBasis="48%"
                        flexGrow={1}
                        borderWidth={1}
                        borderColor={selected ? "$accentPrimary" : "$borderColor"}
                        backgroundColor={selected ? "$backgroundMuted" : "$backgroundSecondary"}
                        borderRadius="$4"
                        paddingVertical="$3"
                        paddingHorizontal="$3"
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={t(labelKey)}>
                        <HStack gap="$2" alignItems="center">
                          <Icon
                            as={icon}
                            size={18}
                            color={selected ? "$accentPrimary" : "$typographySecondary"}
                          />
                          <Text
                            size="sm"
                            fontWeight={selected ? "600" : "400"}
                            color={selected ? "$accentPrimary" : "$typography"}>
                            {t(labelKey)}
                          </Text>
                        </HStack>
                      </Pressable>
                    );
                  })}
                </HStack>
              </VStack>
            </Animated.View>

            {/* Message */}
            <Animated.View entering={enter(2)}>
              <VStack gap="$2">
                <Text size="sm" fontWeight="600" color="$typography">
                  {t("feedback.messageLabel")}
                </Text>
                <Input
                  value={message}
                  onChangeText={(v) => {
                    setMessage(v);
                    markEdited();
                  }}
                  placeholder={t(
                    type ? `feedback.messagePlaceholder.${type}` : "feedback.messagePlaceholder"
                  )}
                  multiline
                  size="md"
                  minHeight={120}
                  paddingTop="$3"
                  textAlignVertical="top"
                  maxLength={4000}
                  accessibilityLabel={t("feedback.messageLabel")}
                />
              </VStack>
            </Animated.View>

            {supportsLogs ? (
              <Animated.View entering={enter(2)}>
                <VStack gap="$4">
                  {areaPicker}
                  {aboutAlarms ? alarmQuestion : null}
                </VStack>
              </Animated.View>
            ) : null}

            {/* Diagnostics (crash/bug) */}
            {supportsLogs ? (
              <Animated.View entering={enter(3)}>
                <Card padding="$3">
                  <VStack gap="$2">
                    <HStack alignItems="center" justifyContent="space-between" gap="$3">
                      <HStack gap="$2" alignItems="center" flexShrink={1}>
                        <Icon as={FileText} size={18} color="$typographySecondary" />
                        <VStack flexShrink={1}>
                          <Text size="sm" fontWeight="600" color="$typography">
                            {logsAttached ? t("feedback.logs.attached") : t("feedback.logs.title")}
                          </Text>
                          <Text size="xs" color="$typographySecondary" lineHeight={16}>
                            {logsAttached && logAttachment
                              ? formatFileSizeLocale(logAttachment.bytes, t)
                              : t("feedback.logs.subtitle")}
                          </Text>
                        </VStack>
                      </HStack>
                      {logsAttached ? (
                        <Pressable
                          onPress={() => {
                            setLogsRemoved(true);
                            markEdited();
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={t("feedback.logs.remove")}>
                          <Text size="sm" color="$accentPrimary">
                            {t("feedback.logs.remove")}
                          </Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => {
                            setLogsRemoved(false);
                            markEdited();
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={t("feedback.logs.addBack")}>
                          <Text size="sm" color="$accentPrimary">
                            {t("feedback.logs.addBack")}
                          </Text>
                        </Pressable>
                      )}
                    </HStack>

                    {logsAttached && logAttachment && typeof logAttachment.body === "string" ? (
                      <LogPreview body={logAttachment.body} bounded />
                    ) : null}
                  </VStack>
                </Card>
              </Animated.View>
            ) : null}

            <Animated.View entering={enter(3)}>
              <ReportContents
                log={logsAttached}
                alarm={logsAttached && aboutAlarms}
                athkar={logsAttached && aboutAthkar}
              />
            </Animated.View>

            {/* Contact */}
            <Animated.View entering={enter(4)}>
              <VStack gap="$2">
                <Text size="sm" fontWeight="600" color="$typography">
                  {t("feedback.contactLabel")}
                </Text>
                <Input
                  value={contact}
                  onChangeText={(v) => {
                    setContact(v);
                    markEdited();
                  }}
                  placeholder={t("feedback.contactPlaceholder")}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  size="md"
                  maxLength={256}
                  accessibilityLabel={t("feedback.contactLabel")}
                />
                <Text size="xs" color="$mutedSky">
                  {t("feedback.contactHint")}
                </Text>
              </VStack>
            </Animated.View>

            {/* Add details disclosure */}
            <Animated.View entering={enter(5)}>
              <VStack gap="$3">
                <Pressable
                  onPress={() => setDetailsOpen((v) => !v)}
                  minHeight={44}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: detailsOpen }}
                  accessibilityLabel={t(
                    detailsOpen ? "feedback.details.hide" : "feedback.details.show"
                  )}>
                  <HStack alignItems="center" gap="$2">
                    <Icon
                      as={detailsOpen ? ChevronUp : ChevronDown}
                      size={18}
                      color="$accentPrimary"
                    />
                    <Text size="sm" fontWeight="600" color="$accentPrimary">
                      {t(detailsOpen ? "feedback.details.hide" : "feedback.details.show")}
                    </Text>
                  </HStack>
                </Pressable>

                {detailsOpen ? (
                  <VStack gap="$4">
                    {supportsLogs ? null : areaPicker}

                    {/* Image */}
                    <VStack gap="$2">
                      <Text size="sm" fontWeight="600" color="$typography">
                        {t("feedback.image.label")}
                      </Text>
                      {image ? (
                        <HStack gap="$3" alignItems="center">
                          <Image
                            source={{ uri: (image.body as { uri: string }).uri }}
                            style={{ width: 56, height: 56, borderRadius: 8 }}
                          />
                          <Text size="xs" color="$mutedSky" flexShrink={1}>
                            {formatFileSizeLocale(image.bytes, t)}
                          </Text>
                          <Pressable
                            onPress={() => {
                              setImage(null);
                              markEdited();
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={t("feedback.image.remove")}>
                            <Icon as={X} size={18} color="$mutedSky" />
                          </Pressable>
                        </HStack>
                      ) : (
                        <Card.Pressable
                          onPress={onPickImage}
                          disabled={submitting}
                          borderWidth={1}
                          borderColor="$borderColor"
                          paddingVertical="$3"
                          paddingHorizontal="$3"
                          accessibilityRole="button"
                          accessibilityLabel={t("feedback.image.add")}>
                          <HStack gap="$2" alignItems="center">
                            <Icon as={ImagePlus} size={18} color="$typographySecondary" />
                            <Text size="sm" color="$typography">
                              {t("feedback.image.add")}
                            </Text>
                          </HStack>
                        </Card.Pressable>
                      )}
                      {imageError ? (
                        <Text size="xs" color="$error">
                          {imageError}
                        </Text>
                      ) : null}
                      <SpokenStatus testID={FEEDBACK_STATUS_ID.IMAGE} message={imageError} />
                    </VStack>
                  </VStack>
                ) : null}
              </VStack>
            </Animated.View>

            {/* Submit — the button itself becomes the progress indicator while sending. */}
            <Animated.View entering={enter(6)}>
              <VStack gap="$3">
                {offline ? (
                  <HStack gap="$2" alignItems="center" justifyContent="center">
                    <Icon as={WifiOff} size={16} color="$mutedSky" />
                    <Text size="sm" color="$mutedSky">
                      {t("feedback.offline")}
                    </Text>
                  </HStack>
                ) : null}

                {errorText ? (
                  <Text size="sm" color="$error" textAlign="center">
                    {errorText}
                  </Text>
                ) : null}
                {/* Mounted before either status, so TalkBack hears each change. */}
                <SpokenStatus
                  testID={FEEDBACK_STATUS_ID.OFFLINE}
                  message={offline ? t("feedback.offline") : null}
                />
                <SpokenStatus testID={FEEDBACK_STATUS_ID.FAILED} message={errorText} />

                <Button
                  intent="outline"
                  width="100%"
                  position="relative"
                  overflow="hidden"
                  disabled={!type || submitting || offline}
                  opacity={!type || offline ? 0.5 : 1}
                  onPress={onSend}
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    submitting
                      ? "feedback.sending"
                      : status === SEND_STATUS.ERROR
                        ? "feedback.retry"
                        : "feedback.send"
                  )}>
                  {submitting ? (
                    <>
                      <Box
                        position="absolute"
                        start={0}
                        top={0}
                        bottom={0}
                        width={`${Math.round(progress * 100)}%`}
                        backgroundColor="$accentPrimary"
                        opacity={0.18}
                      />
                      <Button.Text>{t("feedback.sending")}</Button.Text>
                    </>
                  ) : (
                    <Button.Text>
                      {t(status === SEND_STATUS.ERROR ? "feedback.retry" : "feedback.send")}
                    </Button.Text>
                  )}
                </Button>

                {offline && logsAttached ? (
                  <Button
                    intent="link"
                    alignSelf="center"
                    disabled={sharing}
                    onPress={onShareOffline}
                    accessibilityRole="button"
                    accessibilityLabel={t("feedback.offlineShare")}>
                    <Button.Icon as={Share2} />
                    <Button.Text>{t("feedback.offlineShare")}</Button.Text>
                  </Button>
                ) : null}
              </VStack>
            </Animated.View>
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>
    </ScreenSky>
  );
};

export default FeedbackScreen;

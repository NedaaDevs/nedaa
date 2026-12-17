import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { PermissionStatus } from "expo-notifications";
import { Bell, Moon, Pointer, type LucideIcon } from "lucide-react-native";

import { addSoundSheet } from "@/components/AddCustomSoundModal";
import { OnboardingCard } from "@/components/onboarding/flow/OnboardingCard";
import { StepBody } from "@/components/onboarding/flow/StepBody";
import { StepHeading } from "@/components/onboarding/flow/StepHeading";
import type { StepProps } from "@/components/onboarding/flow/types";
import { useBusyRequest } from "@/components/onboarding/flow/useBusyRequest";
import { useStepPrimary } from "@/components/onboarding/flow/useStepPrimary";
import { FocusCountdown } from "@/components/today/FocusCountdown";
import { PrayerGrid } from "@/components/today/PrayerGrid";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { SkyOccluder } from "@/components/ui/sky-background";
import { SoundPicker } from "@/components/ui/sound-picker";
import { SoundPreview } from "@/components/ui/sound-preview";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  NOTIFICATION_ACCESS,
  NOTIFICATION_FIELD,
  NOTIFICATION_TYPE,
} from "@/constants/Notification";
import { ALERTS_ANSWER, ONBOARDING_PART, type AlertsAnswer } from "@/constants/Onboarding";
import { DEFAULT_ATHAN_SOUND, isAthanSound, SILENT_SOUND, SOUND_ASSETS } from "@/constants/sounds";
import { PlatformType } from "@/enums/app";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useIosAnnouncement } from "@/hooks/useIosAnnouncement";
import { useNotificationAccess } from "@/hooks/useNotificationAccess";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useNotificationStore } from "@/stores/notification";
import { AppLogger } from "@/utils/appLogger";
import { isCustomSoundKey } from "@/utils/customSoundHelpers";
import { errorText } from "@/utils/errorText";
import { askNotificationPermission } from "@/utils/notificationAccess";
import { checkPermissions, requestNotificationPermission } from "@/utils/notifications";
import {
  getPreviewSource,
  getSoundChoices,
  isNotificationSound,
  soundPreviewManager,
} from "@/utils/sound";

const log = AppLogger.create("notifications");

const ATHAN_SAMPLE = SOUND_ASSETS[DEFAULT_ATHAN_SOUND].previewSource;

/** Whether notifications were granted; a failed request counts as denied. */
const requestGranted = async () => {
  try {
    const { status } = await requestNotificationPermission();
    return status === PermissionStatus.GRANTED;
  } catch (error) {
    log.w("Onboarding", `request failed: ${errorText(error)}`);
    return false;
  }
};

/** Asks for notification permission beside the next prayer. */
export const NotificationsStep = ({
  onNext,
  setBusy,
  setPrimary,
  headingRef,
  onHeadingLayout,
  progress,
}: StepProps) => {
  const { t } = useTranslation();
  const [denied, setDenied] = useState(false);
  const { request } = useBusyRequest(setBusy);
  const deniedBody = t("onboarding.notifications.deniedBody");
  useIosAnnouncement(denied ? deniedBody : null);

  const allow = () =>
    request(() =>
      requestGranted().then((granted) => {
        if (granted) onNext();
        else setDenied(true);
      })
    );

  useStepPrimary(
    setPrimary,
    denied ? null : { label: t("onboarding.notifications.allowNotifications"), onPress: allow }
  );

  return (
    <StepBody>
      <StepHeading
        headingRef={headingRef}
        onHeadingLayout={onHeadingLayout}
        progress={progress}
        title={t("onboarding.notifications.question")}
      />
      <SkyOccluder>
        <OnboardingCard gap="$3">
          <HStack gap="$3" alignItems="center">
            <Icon as={Bell} size="lg" color="$accent" />
            <Text flex={1} size="sm" color="$fg">
              {t("onboarding.notifications.card")}
            </Text>
          </HStack>
          {/* Only iOS marks the athan time-sensitive, which asks to come
              through a Focus. */}
          {Platform.OS === PlatformType.IOS ? (
            <Text size="sm" color="$mutedSky">
              {t("onboarding.notifications.focusNote")}
            </Text>
          ) : null}
          <SoundPreview
            source={ATHAN_SAMPLE}
            playLabel={t("onboarding.notifications.hearAthan")}
            stopLabel={t("onboarding.notifications.stopAthan")}
            showLabel
          />
          {denied ? (
            <Text
              testID={ONBOARDING_PART.NOTIFICATIONS_DENIED}
              accessibilityLiveRegion="polite"
              size="sm"
              color="$mutedSky">
              {deniedBody}
            </Text>
          ) : null}
        </OnboardingCard>
      </SkyOccluder>
      <FocusCountdown />
    </StepBody>
  );
};

const TYPE = NOTIFICATION_TYPE.PRAYER;

/** What the phone holds now; refused only once it will not ask again. */
const readAnswer = async (): Promise<AlertsAnswer> => {
  // Status and canAskAgain from one read, so they describe the same moment.
  const { status, canAskAgain } = await checkPermissions();
  if (status === PermissionStatus.GRANTED) return ALERTS_ANSWER.GRANTED;
  // Android also reports denied for a phone it has not asked, or may ask again.
  const closed = status === PermissionStatus.DENIED && canAskAgain === false;
  return closed ? ALERTS_ANSWER.REFUSED : ALERTS_ANSWER.OPEN;
};

/** The phone's answer, read again on each return to the app. */
const usePhoneAnswer = () => {
  const [answer, setAnswer] = useState<AlertsAnswer>(ALERTS_ANSWER.OPEN);
  const { becameActiveAt } = useAppVisibility();

  useEffect(() => {
    let live = true;
    void readAnswer()
      .then((read) => {
        if (live) setAnswer(read);
      })
      .catch((error) => log.w("Onboarding", `read failed: ${errorText(error)}`));
    return () => {
      live = false;
    };
  }, [becameActiveAt]);

  return [answer, setAnswer] as const;
};

/** A quiet line with its mark. */
const Note = ({ icon, text }: { icon: LucideIcon; text: string }) => (
  <HStack gap="$3" alignItems="flex-start">
    <Icon as={icon} size="md" color="$muted" />
    <Text flex={1} size="sm" typography="body" color="$mutedSky">
      {text}
    </Text>
  </HStack>
);

/** Whether the sound may be called the athan: a file the person added may not. */
const isBundledAthan = (sound: string) => isAthanSound(sound) && !isCustomSoundKey(sound);

/** The line under the heading, fitted to what the chosen sound plays. */
const bodyKey = (sound: string) => {
  if (sound === SILENT_SOUND) return "onboarding.alerts.bodySilent";
  return isBundledAthan(sound) ? "onboarding.alerts.body" : "onboarding.alerts.bodyShort";
};

/** Says what will happen, lets the athan be heard and chosen, then asks. */
export const AlertsStep = ({
  onNext,
  leaving,
  setBusy,
  setPrimary,
  headingRef,
  onHeadingLayout,
  progress,
}: StepProps) => {
  const { t } = useTranslation();
  const [answer, setAnswer] = usePhoneAnswer();
  const sound = useNotificationStore((state) => state.settings.defaults.prayer.sound);
  const updateDefault = useNotificationStore((state) => state.updateDefault);
  const customSounds = useCustomSoundsStore((state) => state.customSounds);
  // A prayer with its own sound ignores the default, so no one sound is true here.
  const mixed = useNotificationStore((state) =>
    Object.values(state.settings.overrides).some((prayer) => prayer.prayer?.sound !== undefined)
  );
  const { request, requesting } = useBusyRequest(setBusy);
  const denied = answer === ALERTS_ANSWER.REFUSED;
  const deniedBody = t("onboarding.notifications.deniedBody");
  useIosAnnouncement(denied ? deniedBody : null);
  const { access, action } = useNotificationAccess();

  // Refused for good, nothing will play, so no line says it will.
  const body = t(mixed ? "onboarding.alerts.bodyOwn" : bodyKey(sound));

  // Skip ends the walk while this step is still drawn.
  useEffect(() => {
    if (leaving) void soundPreviewManager.stopPreview();
  }, [leaving]);

  const athan = isBundledAthan(sound);
  const sounds = getSoundChoices(TYPE, customSounds, t);
  const source =
    sounds.find((option) => option.value === sound)?.previewSource ?? getPreviewSource(TYPE, sound);

  const turnOn = () => {
    void request(async () => {
      // The phone's question must not open over a playing athan.
      await soundPreviewManager.stopPreview();
      // The shared ask, so the settings action reads the new answer.
      const granted = (await askNotificationPermission()) === PermissionStatus.GRANTED;
      if (granted) {
        setAnswer(ALERTS_ANSWER.GRANTED);
        // Books the alerts the grant allows; the walk does not wait for it.
        void useNotificationStore
          .getState()
          .requestReschedule()
          .catch((error) => log.w("Onboarding", `booking failed: ${errorText(error)}`));
        onNext();
        return;
      }
      // One no may leave the phone willing to ask again.
      await readAnswer()
        .then(setAnswer)
        .catch((error) => log.w("Onboarding", `read failed: ${errorText(error)}`));
    });
  };

  // With the answer given either way, the frame's Continue is the way on.
  useStepPrimary(
    setPrimary,
    answer !== ALERTS_ANSWER.OPEN ? null : { label: t("onboarding.alerts.turnOn"), onPress: turnOn }
  );

  return (
    <StepBody>
      <StepHeading
        headingRef={headingRef}
        onHeadingLayout={onHeadingLayout}
        progress={progress}
        title={t("onboarding.notifications.question")}
        body={denied ? undefined : body}
      />
      <SkyOccluder>
        <PrayerGrid nextOnly mark={Bell} />
      </SkyOccluder>
      {mixed ? null : (
        <SkyOccluder>
          <OnboardingCard gap="$3">
            {athan ? (
              <SoundPreview
                source={source}
                playLabel={t("onboarding.notifications.hearAthan")}
                stopLabel={t("onboarding.notifications.stopAthan")}
                showLabel
                disabled={requesting}
              />
            ) : null}
            <SoundPicker
              addSheet={addSoundSheet}
              label={t("onboarding.alerts.sound")}
              options={sounds}
              value={sound}
              showPreview={!athan && sound !== SILENT_SOUND}
              disabled={requesting}
              onChange={(next) => {
                if (isNotificationSound(TYPE, next)) {
                  void updateDefault(TYPE, NOTIFICATION_FIELD.SOUND, next).catch((error) =>
                    log.w("Onboarding", `sound write failed: ${errorText(error)}`)
                  );
                }
              }}
            />
          </OnboardingCard>
        </SkyOccluder>
      )}
      <SkyOccluder>
        <VStack gap="$3">
          <Note icon={Pointer} text={t("onboarding.alerts.whereLater")} />
          {/* Only iOS marks the athan time-sensitive, which asks to come
              through a Focus. With a short or silent sound, a prayer's own
              sound, or a refusal for good, no athan is certain. */}
          {Platform.OS === PlatformType.IOS && athan && !mixed && !denied ? (
            <Note icon={Moon} text={t("onboarding.notifications.focusNote")} />
          ) : null}
          {denied ? (
            <Text
              testID={ONBOARDING_PART.NOTIFICATIONS_DENIED}
              accessibilityLiveRegion="polite"
              size="sm"
              color="$fg">
              {deniedBody}
            </Text>
          ) : null}
          {denied && access === NOTIFICATION_ACCESS.DENIED ? (
            <Button
              intent="outline"
              onPress={action.onPress}
              accessibilityLabel={action.label}
              accessibilityHint={action.hint}>
              <Button.Text>{action.label}</Button.Text>
            </Button>
          ) : null}
        </VStack>
      </SkyOccluder>
    </StepBody>
  );
};

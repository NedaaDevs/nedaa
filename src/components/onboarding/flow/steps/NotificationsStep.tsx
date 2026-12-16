import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { PermissionStatus } from "expo-notifications";
import { Bell, Moon, Pointer, type LucideIcon } from "lucide-react-native";

import { addSoundSheet } from "@/components/AddCustomSoundModal";
import { OnboardingCard } from "@/components/onboarding/flow/OnboardingCard";
import { SamplePrayerCards } from "@/components/onboarding/flow/SamplePrayerCards";
import { StepBody } from "@/components/onboarding/flow/StepBody";
import { StepHeading } from "@/components/onboarding/flow/StepHeading";
import type { StepProps } from "@/components/onboarding/flow/types";
import { useBusyRequest } from "@/components/onboarding/flow/useBusyRequest";
import { useStepPrimary } from "@/components/onboarding/flow/useStepPrimary";
import { FocusCountdown } from "@/components/today/FocusCountdown";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { SkyOccluder } from "@/components/ui/sky-background";
import { SoundPicker } from "@/components/ui/sound-picker";
import { SoundPreview } from "@/components/ui/sound-preview";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { NOTIFICATION_FIELD, NOTIFICATION_TYPE } from "@/constants/Notification";
import { ONBOARDING_PART } from "@/constants/Onboarding";
import { DEFAULT_ATHAN_SOUND, isAthanSound, SOUND_ASSETS } from "@/constants/sounds";
import { PlatformType } from "@/enums/app";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useIosAnnouncement } from "@/hooks/useIosAnnouncement";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useNotificationStore } from "@/stores/notification";
import { AppLogger } from "@/utils/appLogger";
import { errorText } from "@/utils/errorText";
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
const SILENT = "silent";

const ALERTS_ANSWER = { OPEN: "open", GRANTED: "granted", REFUSED: "refused" } as const;
type AlertsAnswer = (typeof ALERTS_ANSWER)[keyof typeof ALERTS_ANSWER];

/** The phone's answer as it stands, read again on each return to the app. */
const usePhoneAnswer = () => {
  const [answer, setAnswer] = useState<AlertsAnswer>(ALERTS_ANSWER.OPEN);
  const { becameActiveAt } = useAppVisibility();

  useEffect(() => {
    let live = true;
    const read = async () => {
      const { status } = await checkPermissions();
      // Android calls an unasked phone denied, so only a closed question counts.
      const closed =
        status === PermissionStatus.DENIED &&
        !(await Notifications.getPermissionsAsync()).canAskAgain;
      return { status, closed };
    };
    void read()
      .then(({ status, closed }) => {
        if (!live) return;
        setAnswer((known) => {
          if (status === PermissionStatus.GRANTED) return ALERTS_ANSWER.GRANTED;
          if (closed) return ALERTS_ANSWER.REFUSED;
          return known === ALERTS_ANSWER.REFUSED ? known : ALERTS_ANSWER.OPEN;
        });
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

/** The line under the heading, fitted to what the chosen sound plays. */
const bodyKey = (sound: string) => {
  if (sound === SILENT) return "onboarding.alerts.bodySilent";
  return isAthanSound(sound) ? "onboarding.alerts.body" : "onboarding.alerts.bodyShort";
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
  const { request } = useBusyRequest(setBusy);
  const denied = answer === ALERTS_ANSWER.REFUSED;
  const deniedBody = t("onboarding.notifications.deniedBody");
  useIosAnnouncement(denied ? deniedBody : null);

  // Skip ends the walk while this step is still drawn.
  useEffect(() => {
    if (leaving) void soundPreviewManager.stopPreview();
  }, [leaving]);

  const athan = isAthanSound(sound);
  const sounds = getSoundChoices(TYPE, customSounds, t);
  const source =
    sounds.find((option) => option.value === sound)?.previewSource ?? getPreviewSource(TYPE, sound);

  const turnOn = () => {
    void request(async () => {
      // The phone's question must not open over a playing athan.
      await soundPreviewManager.stopPreview();
      const granted = await requestGranted();
      setAnswer(granted ? ALERTS_ANSWER.GRANTED : ALERTS_ANSWER.REFUSED);
      if (granted) onNext();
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
        body={t(bodyKey(sound))}
      />
      <SamplePrayerCards count={1} mark={Bell} />
      <SkyOccluder>
        <OnboardingCard gap="$3">
          {athan ? (
            <SoundPreview
              source={source}
              playLabel={t("onboarding.notifications.hearAthan")}
              stopLabel={t("onboarding.notifications.stopAthan")}
              showLabel
            />
          ) : null}
          <SoundPicker
            addSheet={addSoundSheet}
            label={t("onboarding.alerts.sound")}
            options={sounds}
            value={sound}
            showPreview={!athan && sound !== SILENT}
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
      <SkyOccluder>
        <VStack gap="$3">
          <Note icon={Pointer} text={t("onboarding.alerts.whereLater")} />
          {/* Only iOS marks the athan time-sensitive, which asks to come
              through a Focus. */}
          {Platform.OS === PlatformType.IOS ? (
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
        </VStack>
      </SkyOccluder>
    </StepBody>
  );
};

import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Linking, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useState, useEffect, useEffectEvent } from "react";

// Components
import { Box } from "@/components/ui/box";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Icon, type IconProps } from "@/components/ui/icon";
import { Card } from "@/components/ui/card";
import { ListRow } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import ScheduledNotificationDebugModal from "@/components/ScheduledNotificationDebugModal";

import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import NotificationQuickSetup from "@/components/NotificationQuickSetup";
import NotificationTypePanel from "@/components/NotificationTypePanel";

// Icons
import { Bell, Play } from "lucide-react-native";

// Enums
import { PlatformType } from "@/enums/app";

// Hooks
import { useNotificationSettings } from "@/hooks/useNotificationSettings";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useAppVisibility } from "@/hooks/useAppVisibility";

// Utils
import {
  checkPermissions,
  requestNotificationPermission,
  scheduleNotification,
} from "@/utils/notifications";
import { shouldForceReschedule } from "@/utils/notificationReschedule";

// Types
import { PermissionStatus } from "expo-notifications";
import { getEffectiveConfig } from "@/types/notification";

// Constants
import { PRAYER_ID } from "@/constants/Prayer";
import {
  NOTIFICATION_SCHEDULING_STATUS_ID,
  NOTIFICATION_TYPE,
  SYSTEM_SOUND,
} from "@/constants/Notification";
import {
  ScreenSky,
  SkyOccluder,
  SkyScrollView,
  SkyStaticView,
} from "@/components/ui/sky-background";

// Utils

import { debugChannelInfo, getNotificationChannelId } from "@/utils/notificationChannels";
import { getNotificationSound } from "@/utils/sound";
import { scheduleAthan, stopAthan, isAthanPlaying } from "expo-alarm";

/** A card leading to a screen for more of these settings. */
const OpenRow = ({
  destination,
  icon,
}: {
  destination: BackDestination;
  icon: IconProps["as"];
}) => {
  const { t } = useTranslation();
  const title = t(destination.title);

  return (
    <Box marginVertical="$2">
      <ListRow
        icon={icon}
        title={title}
        hint={t("a11y.opens", { name: title })}
        onPress={() => router.navigate(destination.href)}
      />
    </Box>
  );
};

const NotificationSettings = () => {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { becameActiveAt } = useAppVisibility();
  const hapticSelection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const hapticMedium = useHaptic(HAPTIC_FEEDBACK.MEDIUM);

  const {
    settings,
    isScheduling,
    fullAthanPlayback,
    features,
    totalOverrideCount,
    updateAllNotificationToggle,
    updateQuickSetup,
    updateDefault,
    replaceOverride,
    resetOverride,
    scheduleAllNotifications,
    rescheduleIfNeeded,
  } = useNotificationSettings();

  // Permission state
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [canAskPermission, setCanAskPermission] = useState(true);
  const [isCheckingPermission, setIsCheckingPermission] = useState(true);

  // For debugging
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);

  // Reads the permission held before this check, not the one at mount.
  const applyPermissionStatus = useEffectEvent((status: PermissionStatus | null) => {
    const wasGranted = hasPermission === true;
    const granted = status === PermissionStatus.GRANTED;

    setHasPermission(granted);
    // iOS can only send a denied user to Settings; Android may ask again.
    setCanAskPermission(status === PermissionStatus.UNDETERMINED);
    // Render as soon as the cheap permission read resolves — never hold the
    // screen behind a full reschedule.
    setIsCheckingPermission(false);

    // Reschedule off the critical path: forced only when permission has just
    // become granted, otherwise guarded so it skips work already done today. The
    // inline scheduling banner reflects it; the screen never blocks on it.
    if (granted) {
      void rescheduleIfNeeded(shouldForceReschedule(wasGranted, granted));
    }
  });

  // Check permission when app becomes active (user returns from settings)
  useEffect(() => {
    checkPermissions()
      .then(({ status }) => applyPermissionStatus(status))
      .catch((error) => {
        console.error("Failed to check notification permission:", error);
        applyPermissionStatus(null);
      });
  }, [becameActiveAt]);

  const handleRequestPermission = async () => {
    hapticMedium();
    try {
      const { status } = await requestNotificationPermission();
      const granted = status === PermissionStatus.GRANTED;
      setHasPermission(granted);

      // Schedule notifications immediately after permission is granted
      if (granted) {
        await scheduleAllNotifications();
      }
    } catch (error) {
      console.error("Failed to request notification permission:", error);
    }
  };

  const openAppSettings = () => {
    hapticMedium();
    if (Platform.OS === PlatformType.IOS) {
      Linking.openURL("app-settings:");
    } else {
      Linking.openSettings();
    }
  };

  const handleNotificationList = () => {
    setShowNotificationsModal(true);
  };

  // Show permission request UI if no permission
  if (isCheckingPermission) {
    return (
      <ScreenSky>
        <SkyStaticView paddingTop={insets.top}>
          <SkyOccluder column>
            <ScreenHeader
              title={t("settings.notification.title")}
              back={{ fallback: BACK_DESTINATION.SETTINGS }}
            />
          </SkyOccluder>
          <VStack flex={1} justifyContent="center">
            <SkyOccluder column>
              <ScreenContent alignItems="center" paddingVertical="$4">
                <Text color="$typography">{t("common.loading")}</Text>
              </ScreenContent>
            </SkyOccluder>
          </VStack>
        </SkyStaticView>
      </ScreenSky>
    );
  }

  if (!hasPermission) {
    return (
      <ScreenSky>
        <SkyStaticView paddingTop={insets.top}>
          <SkyOccluder column>
            <ScreenHeader
              title={t("settings.notification.title")}
              back={{ fallback: BACK_DESTINATION.SETTINGS }}
            />
          </SkyOccluder>
          <VStack flex={1} justifyContent="center">
            <SkyOccluder column>
              <ScreenContent paddingVertical="$4" alignItems="center" gap="$4">
                <Card padding="$6" width="100%" style={{ maxWidth: 320 }}>
                  <VStack gap="$4" alignItems="center">
                    <Box
                      width={80}
                      height={80}
                      borderRadius={999}
                      backgroundColor="$backgroundInfo"
                      alignItems="center"
                      justifyContent="center">
                      <Icon color="$info" as={Bell} size="xl" />
                    </Box>

                    <VStack gap="$2" alignItems="center">
                      <Text size="xl" fontWeight="600" color="$typography" textAlign="center">
                        {t("notification.permission.title")}
                      </Text>
                      <Text
                        size="sm"
                        color="$typographySecondary"
                        textAlign="center"
                        paddingHorizontal="$2">
                        {t("notification.permission.description")}
                      </Text>
                    </VStack>

                    {canAskPermission ? (
                      <Box width="100%" alignItems="center">
                        <Button onPress={handleRequestPermission} paddingHorizontal="$7" size="lg">
                          <Button.Text>{t("notification.permission.allow")}</Button.Text>
                        </Button>
                      </Box>
                    ) : (
                      <VStack gap="$2" width="100%" alignItems="center">
                        <Text color="$typography" textAlign="center" paddingHorizontal="$2">
                          {t("notification.permission.deniedMessage")}
                        </Text>
                        <Button onPress={openAppSettings} paddingHorizontal="$7" size="lg">
                          <Button.Text>{t("notification.permission.openSettings")}</Button.Text>
                        </Button>
                      </VStack>
                    )}
                  </VStack>
                </Card>
              </ScreenContent>
            </SkyOccluder>
          </VStack>
        </SkyStaticView>
      </ScreenSky>
    );
  }

  return (
    <ScreenSky>
      <SkyScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: 20 }}>
        <SkyOccluder column>
          <ScreenHeader
            title={t("settings.notification.title")}
            back={{ fallback: BACK_DESTINATION.SETTINGS }}
          />
        </SkyOccluder>
        <SkyOccluder column>
          <ScreenContent flex={1} gap="$3">
            {/* Master Toggle */}
            <Card variant="grouped" marginTop="$4">
              <HStack padding="$4" justifyContent="space-between" alignItems="center">
                <VStack flex={1}>
                  <Text size="lg" fontWeight="600" color="$typography">
                    {t("notification.enableAll")}
                  </Text>
                  {totalOverrideCount > 0 && (
                    <Badge size="sm" marginTop="$1" alignSelf="flex-start">
                      <Badge.Text>
                        {t("notification.customSettings", { count: totalOverrideCount })}
                      </Badge.Text>
                    </Badge>
                  )}
                </VStack>
                <Switch
                  value={settings.enabled}
                  onValueChange={(value) => {
                    hapticSelection();
                    updateAllNotificationToggle(value);
                  }}
                  size="lg"
                  accessibilityLabel={t("notification.enableAll")}
                />
              </HStack>
            </Card>

            {settings.enabled && (
              <>
                {/* Quick Setup */}
                <NotificationQuickSetup
                  currentSound={settings.defaults.prayer.sound}
                  vibrationEnabled={settings.defaults.prayer.vibration}
                  onApply={updateQuickSetup}
                  supportsVibration={features.supportsVibration}
                />

                {/* Athan Playback Settings (Android Only) */}
                {Platform.OS === PlatformType.ANDROID && (
                  <OpenRow destination={BACK_DESTINATION.SETTINGS_ATHAN_PLAYBACK} icon={Play} />
                )}

                {/* Prayer Notifications */}
                <NotificationTypePanel
                  type={NOTIFICATION_TYPE.PRAYER}
                  title={t("notification.prayerNotifications")}
                  icon="Bell"
                  defaults={settings.defaults.prayer}
                  overrides={settings.overrides}
                  onDefaultUpdate={(field, value) =>
                    updateDefault(NOTIFICATION_TYPE.PRAYER, field, value)
                  }
                  onOverrideUpdate={(prayerId, config) =>
                    replaceOverride(prayerId, NOTIFICATION_TYPE.PRAYER, config)
                  }
                  onResetOverride={(prayerId) => resetOverride(prayerId, NOTIFICATION_TYPE.PRAYER)}
                  defaultExpanded={true}
                  supportsVibration={features.supportsVibration}
                />

                {/* Iqama Reminders */}
                <NotificationTypePanel
                  type={NOTIFICATION_TYPE.IQAMA}
                  title={t("notification.iqamaReminders")}
                  icon="Clock"
                  defaults={settings.defaults.iqama}
                  overrides={settings.overrides}
                  onDefaultUpdate={(field, value) =>
                    updateDefault(NOTIFICATION_TYPE.IQAMA, field, value)
                  }
                  onOverrideUpdate={(prayerId, config) =>
                    replaceOverride(prayerId, NOTIFICATION_TYPE.IQAMA, config)
                  }
                  onResetOverride={(prayerId) => resetOverride(prayerId, NOTIFICATION_TYPE.IQAMA)}
                  hasTiming={true}
                  timingLabel={t("notification.timeAfterAthan")}
                  supportsVibration={features.supportsVibration}
                />

                {/* Pre-Athan Alerts */}
                <NotificationTypePanel
                  type={NOTIFICATION_TYPE.PRE_ATHAN}
                  title={t("notification.preAthanAlerts")}
                  icon="BellRing"
                  defaults={settings.defaults.preAthan}
                  overrides={settings.overrides}
                  onDefaultUpdate={(field, value) =>
                    updateDefault(NOTIFICATION_TYPE.PRE_ATHAN, field, value)
                  }
                  onOverrideUpdate={(prayerId, config) =>
                    replaceOverride(prayerId, NOTIFICATION_TYPE.PRE_ATHAN, config)
                  }
                  onResetOverride={(prayerId) =>
                    resetOverride(prayerId, NOTIFICATION_TYPE.PRE_ATHAN)
                  }
                  hasTiming={true}
                  timingLabel={t("notification.timeBeforeAthan")}
                  supportsVibration={features.supportsVibration}
                />

                {/* Other Reminders */}
                <OpenRow destination={BACK_DESTINATION.SETTINGS_OTHER_REMINDERS} icon={Bell} />

                {/* Sync Status */}
                {isScheduling && (
                  <Box backgroundColor="$backgroundMuted" padding="$3" borderRadius="$4">
                    <HStack gap="$2" alignItems="center">
                      <Text size="sm" color="$typography">
                        {t("notification.schedulingNotifications")}...
                      </Text>
                    </HStack>
                  </Box>
                )}
                {/* Mounted before the run, so TalkBack hears it start. */}
                <SpokenStatus
                  testID={NOTIFICATION_SCHEDULING_STATUS_ID}
                  message={isScheduling ? t("notification.schedulingNotifications") : null}
                />
              </>
            )}

            {/* Debug/Test Section (Dev Only) */}
            {__DEV__ && (
              <>
                <Box marginTop="$4">
                  <Button intent="outline" size="sm" onPress={scheduleAllNotifications}>
                    <Button.Text>Reschedule All Notifications</Button.Text>
                  </Button>
                </Box>
                <Box marginTop="$4">
                  <Button intent="outline" size="sm" onPress={handleNotificationList}>
                    <Button.Text>List All Notifications</Button.Text>
                  </Button>
                </Box>

                {/* Debug channel info */}
                <Box marginTop="$2">
                  <Button intent="outline" size="sm" onPress={debugChannelInfo}>
                    <Button.Text>Debug Channel Info</Button.Text>
                  </Button>
                </Box>

                {/* Test Athan Service (Android only) */}
                {Platform.OS === PlatformType.ANDROID && (
                  <Box marginTop="$2" gap="$2">
                    <Button
                      intent="outline"
                      size="sm"
                      onPress={async () => {
                        const triggerDate = new Date(Date.now() + 10_000);
                        const fajrConfig = getEffectiveConfig(
                          PRAYER_ID.FAJR,
                          NOTIFICATION_TYPE.PRAYER,
                          settings.defaults,
                          settings.overrides
                        );
                        if (fullAthanPlayback) {
                          const soundKey = fajrConfig.sound;
                          const sound =
                            getNotificationSound(NOTIFICATION_TYPE.PRAYER, soundKey) || soundKey;
                          await scheduleAthan({
                            id: `test_athan_${Date.now()}`,
                            triggerDate,
                            prayerId: PRAYER_ID.FAJR,
                            soundName: sound,
                            title: t("prayerTimes.fajr"),
                            stopLabel: t("common.stop"),
                          });
                        } else {
                          const sound =
                            getNotificationSound(NOTIFICATION_TYPE.PRAYER, fajrConfig.sound) ||
                            SYSTEM_SOUND;
                          const channelId = getNotificationChannelId(
                            PRAYER_ID.FAJR,
                            NOTIFICATION_TYPE.PRAYER,
                            fajrConfig
                          );
                          await scheduleNotification(
                            triggerDate,
                            {
                              title: t("prayerTimes.fajr"),
                              body: t("notification.prayer.body", {
                                prayerName: t("prayerTimes.fajr"),
                              }),
                              sound,
                            },
                            { channelId }
                          );
                        }
                      }}>
                      <Button.Text>
                        {fullAthanPlayback ? "Test Athan (10s)" : "Test Notification (10s)"}
                      </Button.Text>
                    </Button>
                    <Button
                      intent="destructive"
                      size="sm"
                      onPress={() => {
                        if (isAthanPlaying()) stopAthan();
                      }}>
                      <Button.Text>Stop Athan</Button.Text>
                    </Button>
                  </Box>
                )}
              </>
            )}
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>

      <ScheduledNotificationDebugModal
        isOpen={showNotificationsModal}
        onClose={() => setShowNotificationsModal(false)}
      />
    </ScreenSky>
  );
};

export default NotificationSettings;

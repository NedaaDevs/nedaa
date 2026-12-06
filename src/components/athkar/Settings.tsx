import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";
import { useState, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Pressable } from "@/components/ui/pressable";
import { Card } from "@/components/ui/card";

// Components
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { Switch } from "@/components/ui/switch";
import { Divider } from "@/components/ui/divider";
import { Icon } from "@/components/ui/icon";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Volume2, ChevronRight, RotateCcw } from "lucide-react-native";

import { LookRow } from "@/components/athkar/looks/LookRow";
import TimePicker from "@/components/TimePicker";

// Store
import { useAthkarStore } from "@/stores/athkar";
import { useNotificationStore } from "@/stores/notification";

// Constants
import { ATHKAR_GROUP_ORDERS, ATHKAR_TYPE } from "@/constants/Athkar";

// Types
import type { AthkarState } from "@/types/athkar";

// Hooks
import { useClockTime } from "@/hooks/useClockTime";

// Utils
import { deviceTimeZone } from "@/utils/date";

// Contexts
import { useRTL } from "@/contexts/RTLContext";

// The two reminders, each with its own time.
type ReminderPeriod = typeof ATHKAR_TYPE.MORNING | typeof ATHKAR_TYPE.EVENING;

const RESET_MESSAGE = {
  [ATHKAR_TYPE.MORNING]: "athkar.session.resetMessage.morning",
  [ATHKAR_TYPE.EVENING]: "athkar.session.resetMessage.evening",
} as const satisfies Record<AthkarState["currentType"], ParseKeys>;

type Props = {
  /** Scrolls with the settings, above them. */
  header?: ReactNode;
};

// The time picker covers the window, so it sits beside the scroll view, not
// in its content.
const Settings = ({ header }: Props) => {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { isRTL } = useRTL();
  const isArabic = i18n.language === "ar";
  const {
    settings,
    shortVersion,
    currentType,
    toggleShowTranslation,
    toggleShortVersion,
    setGroupOrder,
    resetProgress,
  } = useAthkarStore();

  const { morningNotification, eveningNotification, updateAthkarNotificationSetting } =
    useNotificationStore();
  const clock = useClockTime();

  // A device-local time, so any day gives the same reading.
  const reminderTime = (hour: number, minute: number) =>
    clock(new Date(2000, 0, 1, hour, minute), deviceTimeZone());
  const timeLabel = (spoken: string) =>
    t("a11y.join", { first: t("settings.athkar.notifications.time"), second: spoken });

  const morningTime = reminderTime(morningNotification.hour, morningNotification.minute || 0);
  const eveningTime = reminderTime(eveningNotification.hour, eveningNotification.minute || 0);

  const [showTimePicker, setShowTimePicker] = useState(false);
  const [activeTimeType, setActiveTimeType] = useState<ReminderPeriod | null>(null);

  const handleMorningToggle = () => {
    updateAthkarNotificationSetting({
      type: ATHKAR_TYPE.MORNING,
      enabled: !morningNotification.enabled,
      hour: morningNotification.hour,
      minute: morningNotification.minute,
    });
  };

  const handleEveningToggle = () => {
    updateAthkarNotificationSetting({
      type: ATHKAR_TYPE.EVENING,
      enabled: !eveningNotification.enabled,
      hour: eveningNotification.hour,
      minute: eveningNotification.minute,
    });
  };

  const handleTimeChange = (hour: number, minute: number) => {
    if (activeTimeType === ATHKAR_TYPE.MORNING) {
      updateAthkarNotificationSetting({
        type: ATHKAR_TYPE.MORNING,
        enabled: morningNotification.enabled,
        hour,
        minute,
      });
    } else if (activeTimeType === ATHKAR_TYPE.EVENING) {
      updateAthkarNotificationSetting({
        type: ATHKAR_TYPE.EVENING,
        enabled: eveningNotification.enabled,
        hour,
        minute,
      });
    }
  };

  const openTimePicker = (type: ReminderPeriod) => {
    setActiveTimeType(type);
    setShowTimePicker(true);
  };

  return (
    <>
      <SkyScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}>
        {header && <SkyOccluder column>{header}</SkyOccluder>}
        <SkyOccluder column>
          <ScreenContent>
            <VStack paddingVertical="$4" gap="$4">
              <LookRow />

              {/* Notification Settings Section */}
              <VStack gap="$3">
                {/* Morning Athkar Notification */}
                <Card>
                  <VStack gap="$3">
                    <HStack justifyContent="space-between" alignItems="center">
                      <VStack flex={1} marginEnd="$4">
                        <Text fontWeight="500" color="$typography">
                          {t("settings.athkar.notifications.morning.title")}
                        </Text>
                      </VStack>
                      <Switch
                        value={morningNotification.enabled}
                        onValueChange={handleMorningToggle}
                        accessibilityLabel={t("settings.athkar.notifications.morning.title")}
                      />
                    </HStack>

                    {morningNotification.enabled && (
                      <VStack gap="$2" marginTop="$3">
                        <HStack alignItems="center" justifyContent="space-between">
                          <HStack alignItems="center" gap="$2">
                            {/* The time button says this label. */}
                            <Text
                              size="sm"
                              color="$typographySecondary"
                              accessibilityElementsHidden
                              importantForAccessibility="no-hide-descendants">
                              {t("settings.athkar.notifications.time")}
                            </Text>
                          </HStack>
                          <VStack>
                            <Pressable
                              onPress={() => openTimePicker(ATHKAR_TYPE.MORNING)}
                              accessibilityLabel={timeLabel(morningTime.spoken)}
                              borderRadius="$2"
                              paddingHorizontal="$4"
                              minHeight={44}
                              justifyContent="center"
                              alignItems="center">
                              <Text fontWeight="500" color="$primary">
                                {morningTime.shown}
                              </Text>
                            </Pressable>
                          </VStack>
                        </HStack>
                      </VStack>
                    )}
                  </VStack>
                </Card>

                {/* Evening Athkar Notification */}
                <Card>
                  <VStack gap="$3">
                    <HStack justifyContent="space-between" alignItems="center">
                      <VStack flex={1} marginEnd="$4">
                        <Text fontWeight="500" color="$typography">
                          {t("settings.athkar.notifications.evening.title")}
                        </Text>
                      </VStack>
                      <Switch
                        value={eveningNotification.enabled}
                        onValueChange={handleEveningToggle}
                        accessibilityLabel={t("settings.athkar.notifications.evening.title")}
                      />
                    </HStack>

                    {eveningNotification.enabled && (
                      <VStack gap="$2" marginTop="$3">
                        <HStack alignItems="center" justifyContent="space-between">
                          <HStack alignItems="center" gap="$2">
                            {/* The time button says this label. */}
                            <Text
                              size="sm"
                              color="$typographySecondary"
                              accessibilityElementsHidden
                              importantForAccessibility="no-hide-descendants">
                              {t("settings.athkar.notifications.time")}
                            </Text>
                          </HStack>
                          <VStack>
                            <Pressable
                              onPress={() => openTimePicker(ATHKAR_TYPE.EVENING)}
                              accessibilityLabel={timeLabel(eveningTime.spoken)}
                              borderRadius="$2"
                              paddingHorizontal="$4"
                              minHeight={44}
                              justifyContent="center"
                              alignItems="center">
                              <Text color="$primary" fontWeight="500">
                                {eveningTime.shown}
                              </Text>
                            </Pressable>
                          </VStack>
                        </HStack>
                      </VStack>
                    )}
                  </VStack>
                </Card>
              </VStack>

              <Divider marginVertical="$4" />

              {/* App Settings Section */}
              <VStack gap="$3">
                {/* Auto Move Setting */}
                {/* <Box backgroundColor="$backgroundSecondary" borderRadius="$6" padding="$4">
            <HStack justifyContent="space-between" alignItems="center">
              <VStack flex={1} marginEnd="$4">
                <Text fontWeight="500" color="$typography">
                  {t("settings.athkar.autoMove.title")}
                </Text>
                <Text size="sm" color="$typographySecondary" marginTop="$1">
                  {t("settings.athkar.autoMove.description")}
                </Text>
              </VStack>
              <Switch
                value={settings.autoMoveToNext}
                onValueChange={toggleAutoMove}
              />
            </HStack>
          </Box> */}

                {/* Show Translation Setting — only for non-Arabic locales */}
                {!isArabic && (
                  <Card>
                    <HStack justifyContent="space-between" alignItems="center">
                      <VStack flex={1} marginEnd="$4">
                        <Text fontWeight="500" color="$typography">
                          {t("settings.athkar.showTranslation.title")}
                        </Text>
                        <Text size="sm" color="$typographySecondary" marginTop="$1">
                          {t("settings.athkar.showTranslation.description")}
                        </Text>
                      </VStack>
                      <Switch
                        value={settings.showTranslation}
                        onValueChange={toggleShowTranslation}
                        accessibilityLabel={t("settings.athkar.showTranslation.title")}
                      />
                    </HStack>
                  </Card>
                )}

                {/* Enable short version Setting */}
                <Card>
                  <HStack justifyContent="space-between" alignItems="center">
                    <VStack flex={1} marginEnd="$4">
                      <Text fontWeight="500" color="$typography">
                        {t("settings.athkar.shortVersion.title")}
                      </Text>
                      <Text size="sm" color="$typographySecondary" marginTop="$1">
                        {t("settings.athkar.shortVersion.description", {
                          thikir: t("athkar.items.laIlahaIllaAllahFull"),
                          count: 100,
                          shortCount: 10,
                        })}
                      </Text>
                    </VStack>
                    <Switch
                      value={shortVersion}
                      onValueChange={toggleShortVersion}
                      accessibilityLabel={t("settings.athkar.shortVersion.title")}
                    />
                  </HStack>
                </Card>

                {/* Which text each count of a grouped dhikr shows */}
                <Card>
                  <VStack gap="$3">
                    <VStack>
                      <Text fontWeight="500" color="$typography">
                        {t("settings.athkar.groupOrder.title")}
                      </Text>
                      <Text size="sm" color="$typographySecondary" marginTop="$1">
                        {t("settings.athkar.groupOrder.description")}
                      </Text>
                    </VStack>
                    <SegmentedChoice
                      options={ATHKAR_GROUP_ORDERS}
                      value={settings.groupOrder}
                      onChange={setGroupOrder}
                      accessibilityLabel={t("a11y.athkar.groupOrder.label")}
                      label={(order) => t(`settings.athkar.groupOrder.options.${order}`)}
                      spokenLabel={(order) => t(`a11y.athkar.groupOrder.options.${order}`)}
                    />
                  </VStack>
                </Card>
              </VStack>
            </VStack>

            {/* Audio Settings Link */}
            <VStack paddingVertical="$4" gap="$3">
              <Divider />
              <Card.Pressable
                onPress={() => router.push("/settings/athkar-audio" as any)}
                accessibilityRole="button"
                accessibilityLabel={t("settings.athkarAudio.title")}>
                <HStack justifyContent="space-between" alignItems="center">
                  <HStack alignItems="center" gap="$3" flex={1}>
                    <Icon as={Volume2} size="md" color="$primary" />
                    <VStack flex={1}>
                      <Text fontWeight="500" color="$typography">
                        {t("settings.athkarAudio.title")}
                      </Text>
                      <Text size="sm" color="$typographySecondary">
                        {t("settings.athkarAudio.description")}
                      </Text>
                    </VStack>
                  </HStack>
                  <Icon
                    as={ChevronRight}
                    size="md"
                    color="$typographySecondary"
                    style={isRTL ? { transform: [{ rotate: "180deg" }] } : undefined}
                  />
                </HStack>
              </Card.Pressable>

              <Card>
                <VStack gap="$3">
                  <Text size="sm" color="$typographySecondary">
                    {t(RESET_MESSAGE[currentType])}
                  </Text>
                  <HoldToConfirm
                    label={t("common.resetDailyProgress")}
                    icon={RotateCcw}
                    onConfirm={() => void resetProgress()}
                    screenReaderConfirm={{
                      title: t("common.resetDailyProgress"),
                      message: t(RESET_MESSAGE[currentType]),
                      confirmLabel: t("athkar.myAthkar.reset"),
                      cancelLabel: t("common.cancel"),
                    }}
                  />
                  {/* For a finger; a screen reader confirms in a dialog instead. */}
                  <Text
                    size="xs"
                    textAlign="center"
                    color="$typographySecondary"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants">
                    {t("a11y.athkar.holdToResetHint")}
                  </Text>
                </VStack>
              </Card>
            </VStack>
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>

      <TimePicker
        isVisible={showTimePicker}
        title={
          activeTimeType === ATHKAR_TYPE.MORNING
            ? t("settings.athkar.notifications.morning.title")
            : t("settings.athkar.notifications.evening.title")
        }
        currentHour={
          activeTimeType === ATHKAR_TYPE.MORNING
            ? morningNotification.hour
            : eveningNotification.hour
        }
        currentMinute={
          activeTimeType === ATHKAR_TYPE.MORNING
            ? morningNotification.minute || 0
            : eveningNotification.minute || 0
        }
        isPM={activeTimeType === ATHKAR_TYPE.EVENING}
        onTimeChange={handleTimeChange}
        onClose={() => {
          setShowTimePicker(false);
          setActiveTimeType(null);
        }}
      />
    </>
  );
};

export default Settings;

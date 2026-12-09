import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";
import { useState, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Card } from "@/components/ui/card";

// Components
import { VStack } from "@/components/ui/vstack";
import { Text } from "@/components/ui/text";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { SwitchGroup } from "@/components/ui/switch-group";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { ChoiceSetting } from "@/components/settings/ChoiceSetting";
import { Volume2, RotateCcw } from "lucide-react-native";

import { LookRow } from "@/components/athkar/looks/LookRow";
import { NotificationAccessCallout } from "@/components/NotificationAccessCallout";
import TimePicker from "@/components/TimePicker";

// Store
import { useAthkarStore } from "@/stores/athkar";
import { useNotificationStore } from "@/stores/notification";

// Constants
import { ATHKAR_GROUP_ORDERS, ATHKAR_TYPE } from "@/constants/Athkar";
import { BACK_DESTINATION } from "@/constants/BackDestinations";

// Types
import type { AthkarState } from "@/types/athkar";

// Hooks
import { useClockTime } from "@/hooks/useClockTime";
import { useNotificationAccess } from "@/hooks/useNotificationAccess";

// Utils
import { deviceTimeZone } from "@/utils/date";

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
  const notifications = useNotificationAccess();

  // A device-local time, so any day gives the same reading.
  const reminderTime = (hour: number, minute: number) =>
    clock(new Date(2000, 0, 1, hour, minute), deviceTimeZone());
  const morningTime = reminderTime(morningNotification.hour, morningNotification.minute || 0);
  const eveningTime = reminderTime(eveningNotification.hour, eveningNotification.minute || 0);

  const [showTimePicker, setShowTimePicker] = useState(false);
  const [activeTimeType, setActiveTimeType] = useState<ReminderPeriod | null>(null);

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

  const reminderRow = (type: ReminderPeriod) => {
    const reminder = type === ATHKAR_TYPE.MORNING ? morningNotification : eveningNotification;
    const time = type === ATHKAR_TYPE.MORNING ? morningTime : eveningTime;
    return (
      <SwitchGroup
        variant={LIST_ROW_VARIANT.GROUPED}
        label={t(`settings.athkar.notifications.${type}.title`)}
        value={reminder.enabled}
        onValueChange={(enabled) =>
          updateAthkarNotificationSetting({
            type,
            enabled,
            hour: reminder.hour,
            minute: reminder.minute,
          })
        }>
        <ListRow
          variant={LIST_ROW_VARIANT.PLAIN}
          title={t("settings.athkar.notifications.time")}
          value={time.shown}
          spokenValue={time.spoken}
          onPress={() => openTimePicker(type)}
        />
      </SwitchGroup>
    );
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
          <ScreenContent paddingVertical="$4" gap="$section">
            <LookRow />

            {/* The reminders show only when they can arrive; their stored values wait. */}
            {notifications.blocked ? (
              <NotificationAccessCallout
                access={notifications}
                notAsked={t("alerts.permission.reminders.notAsked")}
                denied={t("alerts.permission.reminders.denied")}
              />
            ) : (
              <ListGroup>
                {reminderRow(ATHKAR_TYPE.MORNING)}
                {reminderRow(ATHKAR_TYPE.EVENING)}
              </ListGroup>
            )}

            <ListGroup>
              {/* Arabic readers read the text itself; others may add its meaning. */}
              {!isArabic && (
                <SwitchGroup
                  variant={LIST_ROW_VARIANT.GROUPED}
                  label={t("settings.athkar.showTranslation.title")}
                  summary={t("settings.athkar.showTranslation.description")}
                  value={settings.showTranslation}
                  onValueChange={toggleShowTranslation}
                />
              )}
              <SwitchGroup
                variant={LIST_ROW_VARIANT.GROUPED}
                label={t("settings.athkar.shortVersion.title")}
                summary={t("settings.athkar.shortVersion.description", {
                  thikir: t("settings.athkar.shortVersion.thikir"),
                  count: 100,
                  shortCount: 10,
                })}
                value={shortVersion}
                onValueChange={toggleShortVersion}
              />
              <ChoiceSetting
                title={t("settings.athkar.groupOrder.title")}
                summary={t("settings.athkar.groupOrder.description")}>
                <SegmentedChoice
                  options={ATHKAR_GROUP_ORDERS}
                  value={settings.groupOrder}
                  onChange={setGroupOrder}
                  accessibilityLabel={t("a11y.athkar.groupOrder.label")}
                  label={(order) => t(`settings.athkar.groupOrder.options.${order}`)}
                  spokenLabel={(order) => t(`a11y.athkar.groupOrder.options.${order}`)}
                />
              </ChoiceSetting>
            </ListGroup>

            <ListRow
              icon={Volume2}
              tile
              title={t("settings.athkarAudio.title")}
              status={t("settings.athkarAudio.description")}
              hint={t("a11y.opens", { name: t("settings.athkarAudio.title") })}
              wrapStatus
              onPress={() => router.push(BACK_DESTINATION.SETTINGS_ATHKAR_AUDIO.href)}
            />

            <Card>
              <VStack gap="$3">
                <Text size="sm" color="$muted">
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
                  color="$muted"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants">
                  {t("a11y.athkar.holdToResetHint")}
                </Text>
              </VStack>
            </Card>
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

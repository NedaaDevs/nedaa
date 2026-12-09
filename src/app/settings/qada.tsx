import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";

// Components
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Pressable } from "@/components/ui/pressable";
import { Icon, type IconProps } from "@/components/ui/icon";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Input } from "@/components/ui/input";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { ErrorLine } from "@/components/ui/error-line";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { Section } from "@/components/ui/section";
import { SoundPicker } from "@/components/ui/sound-picker";
import { SwitchGroup } from "@/components/ui/switch-group";
import { addSoundSheet } from "@/components/AddCustomSoundModal";
import { NotificationAccessCallout } from "@/components/NotificationAccessCallout";

// Stores
import { useQadaStore } from "@/stores/qada";
import { QADA_REMINDER_DAYS, QADA_REMINDER_TYPE, type QadaReminderType } from "@/constants/Qada";
import { useNotificationStore } from "@/stores/notification";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useLocationStore } from "@/stores/location";
import appStore from "@/stores/app";

// Utils
import { getSoundChoices, systemSoundChoice } from "@/utils/sound";
import { formatNumberToLocale, normalizeNumber } from "@/utils/number";
import {
  customDateFromPicker,
  customReminderPassed,
  earliestCustomDate,
} from "@/utils/qadaNotificationScheduler";

// Hooks
import { useHaptic } from "@/hooks/useHaptic";
import { useFocusWhenUnblocked, useNotificationAccess } from "@/hooks/useNotificationAccess";
import { useLayoutFocus } from "@/hooks/useLayoutFocus";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SECTION_KIND } from "@/constants/Section";
import type { QadaNotificationConfig } from "@/types/notification";

// Icons
import {
  CalendarDays,
  Calendar,
  BellOff,
  Eye,
  EyeOff,
  Vibrate,
  ChevronDown,
  TriangleAlert,
  RotateCcw,
} from "lucide-react-native";

// Keyed by type, so a type added to the constant cannot go without a row.
const REMINDER_TYPE_ROWS: Record<QadaReminderType, { label: string; icon: IconProps["as"] }> = {
  [QADA_REMINDER_TYPE.NONE]: { label: "qada.reminderNone", icon: BellOff },
  [QADA_REMINDER_TYPE.RAMADAN]: { label: "qada.reminderRamadan", icon: CalendarDays },
  [QADA_REMINDER_TYPE.CUSTOM]: { label: "qada.reminderCustom", icon: Calendar },
};
const REMINDER_TYPES = Object.values(QADA_REMINDER_TYPE).map((value) => ({
  value,
  ...REMINDER_TYPE_ROWS[value],
}));

const QadaSettings = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const hapticSuccess = useHaptic(HAPTIC_FEEDBACK.SUCCESS);
  const hapticWarning = useHaptic(HAPTIC_FEEDBACK.WARNING);

  // Stores
  const {
    reminderType,
    reminderDays,
    customDate,
    privacyMode,
    updateSettings,
    getRemaining,
    resetAll,
    loadData,
    totalMissed,
    totalCompleted,
  } = useQadaStore();
  const remaining = getRemaining();
  const { settings } = useNotificationStore();
  const { customSounds } = useCustomSoundsStore();
  const timezone = useLocationStore((state) => state.locationDetails.timezone);
  const notifications = useNotificationAccess();
  // Once allowed, the pressed button is gone; the reader lands on the form.
  const reminderTitle = useLayoutFocus();
  useFocusWhenUnblocked(notifications.blocked, reminderTitle.ref);

  // Local state
  const [tempReminderType, setTempReminderType] = useState<QadaReminderType>(reminderType);
  const [tempReminderDays, setTempReminderDays] = useState(
    reminderDays || QADA_REMINDER_DAYS.DEFAULT
  );
  const [tempReminderDaysText, setTempReminderDaysText] = useState(
    (reminderDays || QADA_REMINDER_DAYS.DEFAULT).toString()
  );
  const [tempCustomDate, setTempCustomDate] = useState(customDate);
  const [tempPrivacyMode, setTempPrivacyMode] = useState(privacyMode);
  const [tempQadaSound, setTempQadaSound] = useState(settings.defaults.qada.sound);
  const [tempQadaVibration, setTempQadaVibration] = useState(settings.defaults.qada.vibration);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [daysError, setDaysError] = useState<string | null>(null);
  // When the custom date was last read against the clock: on open, on each
  // change and on each press of Save.
  const [checkedAt, setCheckedAt] = useState(() => new Date());

  // Danger Zone state
  const [dangerZoneExpanded, setDangerZoneExpanded] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // The phone's own sound first, then the bundled and custom ones.
  const soundChoices = [systemSoundChoice(t), ...getSoundChoices("qada", customSounds || [], t)];

  const customDateShown = tempCustomDate
    ? formatNumberToLocale(
        new Date(tempCustomDate).toLocaleDateString(appStore.getState().locale, {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      )
    : t("qada.selectDate");
  // Read on the scheduler's clock: a passed date cannot fire as a one-time reminder.
  const customDatePassed =
    tempCustomDate !== null && customReminderPassed(tempCustomDate, timezone, checkedAt);
  const earliestDate = earliestCustomDate(timezone);

  const handleSave = async () => {
    // The clock may cross the reminder hour while the screen stays open.
    const pressedAt = new Date();
    setCheckedAt(pressedAt);
    if (
      tempReminderType === QADA_REMINDER_TYPE.CUSTOM &&
      tempCustomDate !== null &&
      customReminderPassed(tempCustomDate, timezone, pressedAt)
    ) {
      return;
    }
    try {
      setIsSavingSettings(true);
      await hapticSuccess();

      // IMPORTANT: Update notification settings FIRST before qada settings
      // This ensures the enabled flag is set before scheduling is triggered
      const { updateDefault } = useNotificationStore.getState();

      // Enable qada notifications if reminder type is not 'none', disable otherwise
      await updateDefault("qada", "enabled", tempReminderType !== QADA_REMINDER_TYPE.NONE);
      await updateDefault("qada", "sound", tempQadaSound);
      await updateDefault("qada", "vibration", tempQadaVibration);

      // Now update qada-specific settings (this triggers scheduling with correct enabled state)
      const qadaSuccess = await updateSettings({
        reminder_type: tempReminderType,
        reminder_days: tempReminderType === QADA_REMINDER_TYPE.RAMADAN ? tempReminderDays : null,
        custom_date: tempReminderType === QADA_REMINDER_TYPE.CUSTOM ? tempCustomDate : null,
        privacy_mode: tempPrivacyMode ? 1 : 0,
      });

      if (qadaSuccess) {
        router.back();
      }
    } catch (error) {
      console.error("Error saving settings:", error);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleResetComplete = async () => {
    setIsResetting(true);
    try {
      await resetAll();
      await loadData();
      await hapticSuccess();
    } catch (error) {
      console.error("Error resetting qada data:", error);
      await hapticWarning();
    } finally {
      setIsResetting(false);
    }
  };

  const onDaysChange = (text: string) => {
    // Normalize the input first (convert Arabic digits to ASCII)
    const normalizedText = normalizeNumber(text);

    // Allow empty string or only digits
    if (normalizedText === "" || /^\d+$/.test(normalizedText)) {
      setTempReminderDaysText(normalizedText);

      // Validate the number
      if (normalizedText === "") {
        setDaysError(null);
      } else {
        const num = parseInt(normalizedText);
        if (isNaN(num) || num < QADA_REMINDER_DAYS.MIN || num > QADA_REMINDER_DAYS.MAX) {
          setDaysError(
            t("qada.daysError", {
              min: formatNumberToLocale(String(QADA_REMINDER_DAYS.MIN)),
              max: formatNumberToLocale(String(QADA_REMINDER_DAYS.MAX)),
            })
          );
        } else {
          setDaysError(null);
          setTempReminderDays(num);
        }
      }
    }
  };

  const onDaysBlur = () => {
    // If empty or invalid on blur, reset to default
    if (tempReminderDaysText === "") {
      setTempReminderDaysText(String(QADA_REMINDER_DAYS.DEFAULT));
      setTempReminderDays(QADA_REMINDER_DAYS.DEFAULT);
      setDaysError(null);
    } else {
      const num = parseInt(tempReminderDaysText);
      if (num < QADA_REMINDER_DAYS.MIN || num > QADA_REMINDER_DAYS.MAX) {
        setTempReminderDaysText(String(QADA_REMINDER_DAYS.DEFAULT));
        setTempReminderDays(QADA_REMINDER_DAYS.DEFAULT);
        setDaysError(null);
      }
    }
  };

  return (
    <ScreenSky>
      {/* The bar is window chrome: it stays above the scroll. */}
      <View style={{ paddingTop: insets.top }}>
        <SkyOccluder>
          <ScreenHeader variant="bar" title={t("qada.notificationSettings")} back />
        </SkyOccluder>
      </View>

      <BelowFixedBar>
        <SkyScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: totalMissed > 0 || totalCompleted > 0 ? 200 : 120,
          }}>
          <SkyOccluder column>
            <ScreenContent gap="$section" paddingTop="$6" paddingBottom="$4">
              {/* The reminder shows only when it can arrive; its stored values wait. */}
              <NotificationAccessCallout
                access={notifications}
                notAsked={t("alerts.permission.reminders.notAsked")}
                denied={t("alerts.permission.reminders.denied")}
              />
              {notifications.blocked ? null : (
                <>
                  <Section
                    title={t("qada.reminderType")}
                    kind={SECTION_KIND.LABEL}
                    titleFocus={reminderTitle}>
                    <ChoiceGroup label={t("qada.reminderType")} variant={LIST_ROW_VARIANT.GROUPED}>
                      {REMINDER_TYPES.map((option) => {
                        const selected = tempReminderType === option.value;
                        return (
                          <ChoiceRow
                            key={option.value}
                            title={t(option.label)}
                            selected={selected}
                            onPress={() => {
                              setTempReminderType(option.value);
                              setCheckedAt(new Date());
                            }}
                            leading={
                              <Icon
                                as={option.icon}
                                size="md"
                                color={selected ? "$accent" : "$muted"}
                              />
                            }
                          />
                        );
                      })}
                    </ChoiceGroup>

                    {/* Ramadan Days Configuration */}
                    {tempReminderType === QADA_REMINDER_TYPE.RAMADAN && (
                      <Card gap="$2">
                        <HStack alignItems="center" justifyContent="space-between" gap="$3">
                          <Text size="sm" fontWeight="500" color="$fg" flexShrink={1}>
                            {t("qada.daysBeforeRamadan")}
                          </Text>
                          <Text size="xs" color="$muted">
                            {formatNumberToLocale(String(QADA_REMINDER_DAYS.MIN))}-
                            {formatNumberToLocale(
                              t("qada.days", { count: QADA_REMINDER_DAYS.MAX })
                            )}
                          </Text>
                        </HStack>
                        <Input
                          size="lg"
                          textAlign="center"
                          accessibilityLabel={t("qada.daysBeforeRamadan")}
                          accessibilityHint={daysError ?? undefined}
                          value={formatNumberToLocale(tempReminderDaysText)}
                          onChangeText={onDaysChange}
                          onBlur={onDaysBlur}
                          keyboardType="numeric"
                          invalid={daysError !== null}
                          maxLength={3}
                          placeholder={formatNumberToLocale(String(QADA_REMINDER_DAYS.DEFAULT))}
                        />
                        {daysError && <ErrorLine message={daysError} announce />}
                      </Card>
                    )}

                    {/* Custom Date Configuration */}
                    {tempReminderType === QADA_REMINDER_TYPE.CUSTOM && (
                      <VStack gap="$2">
                        <ListGroup>
                          <ListRow
                            variant={LIST_ROW_VARIANT.GROUPED}
                            icon={CalendarDays}
                            title={t("qada.customDate")}
                            status={customDateShown}
                            onPress={() => setShowDatePicker(true)}
                          />
                        </ListGroup>
                        {customDatePassed && <ErrorLine message={t("qada.dateInPast")} announce />}

                        {/* Date Picker Modal */}
                        {showDatePicker && (
                          <DateTimePicker
                            value={
                              tempCustomDate && new Date(tempCustomDate) >= earliestDate
                                ? new Date(tempCustomDate)
                                : earliestDate
                            }
                            minimumDate={earliestDate}
                            mode="date"
                            display="spinner"
                            locale={appStore.getState().locale}
                            onValueChange={(_event, selectedDate) => {
                              setShowDatePicker(false);
                              setTempCustomDate(customDateFromPicker(selectedDate));
                              setCheckedAt(new Date());
                            }}
                            onDismiss={() => setShowDatePicker(false)}
                          />
                        )}
                      </VStack>
                    )}

                    {/* Privacy Mode */}
                    {tempReminderType !== QADA_REMINDER_TYPE.NONE && (
                      <VStack gap="$2">
                        <ListGroup>
                          <SwitchGroup
                            variant={LIST_ROW_VARIANT.GROUPED}
                            icon={tempPrivacyMode ? EyeOff : Eye}
                            label={t("qada.privacyMode")}
                            summary={
                              tempPrivacyMode ? t("qada.privacyEnabled") : t("qada.privacyDisabled")
                            }
                            value={tempPrivacyMode}
                            onValueChange={setTempPrivacyMode}
                          />
                        </ListGroup>

                        {/* Privacy Example */}
                        <Card variant="outline" size="sm" gap="$1">
                          <Text size="xs" fontWeight="500" color="$muted">
                            {tempPrivacyMode ? t("qada.privacyEnabled") : t("qada.privacyDisabled")}{" "}
                            - {t("qada.notificationPreview")}
                          </Text>
                          <Text size="sm" color="$fg">
                            {tempPrivacyMode
                              ? t("notification.qada.bodyPrivacy")
                              : formatNumberToLocale(
                                  t("notification.qada.bodyWithCount", { count: remaining })
                                )}
                          </Text>
                        </Card>
                      </VStack>
                    )}
                  </Section>

                  {/* Sound & Vibration */}
                  {tempReminderType !== QADA_REMINDER_TYPE.NONE && (
                    <Section title={t("notification.soundAndVibration")} kind={SECTION_KIND.LABEL}>
                      <Card>
                        <SoundPicker
                          label={t("notification.sound")}
                          options={soundChoices}
                          addSheet={addSoundSheet}
                          value={tempQadaSound}
                          onChange={(sound) =>
                            setTempQadaSound(sound as QadaNotificationConfig["sound"])
                          }
                        />
                      </Card>
                      <ListGroup>
                        <SwitchGroup
                          variant={LIST_ROW_VARIANT.GROUPED}
                          icon={Vibrate}
                          label={t("notification.vibration")}
                          value={tempQadaVibration}
                          onValueChange={setTempQadaVibration}
                        />
                      </ListGroup>
                    </Section>
                  )}

                  {/* Save Button */}
                  <Button
                    intent="primary"
                    size="lg"
                    width="100%"
                    disabled={
                      isSavingSettings ||
                      // Each error holds Save back only while its field shows.
                      (tempReminderType === QADA_REMINDER_TYPE.RAMADAN && daysError !== null) ||
                      (tempReminderType === QADA_REMINDER_TYPE.CUSTOM && customDatePassed)
                    }
                    onPress={handleSave}
                    accessibilityLabel={t("common.save")}>
                    {isSavingSettings ? (
                      <Button.Spinner />
                    ) : (
                      <Button.Text>{t("common.save")}</Button.Text>
                    )}
                  </Button>
                </>
              )}
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>

      {/* Danger Zone - Fixed at Bottom */}
      {(totalMissed > 0 || totalCompleted > 0) && (
        <Box
          position="absolute"
          bottom={0}
          left={0}
          right={0}
          backgroundColor="$bg"
          borderTopWidth={1}
          borderColor="$hairline"
          paddingBottom="$5">
          <ScreenContent gap="$3" paddingVertical="$4">
            <Pressable
              onPress={() => setDangerZoneExpanded(!dangerZoneExpanded)}
              accessibilityRole="button"
              accessibilityState={{ expanded: dangerZoneExpanded }}
              accessibilityLabel={t("qada.dangerZone.title")}
              padding="$4"
              borderRadius="$card"
              borderWidth={1}
              borderColor="$danger"
              backgroundColor="$bg">
              <HStack alignItems="center" justifyContent="space-between">
                <HStack alignItems="center" flex={1} gap="$3">
                  <Icon as={TriangleAlert} size="md" color="$danger" />
                  <Text fontWeight="600" color="$danger">
                    {t("qada.dangerZone.title")}
                  </Text>
                </HStack>
                <Icon as={ChevronDown} size="md" color="$danger" />
              </HStack>
            </Pressable>

            {dangerZoneExpanded && (
              <VStack gap="$3" paddingHorizontal="$2">
                <VStack gap="$1">
                  <Text size="sm" fontWeight="500" color="$fg">
                    {t("qada.dangerZone.resetTitle")}
                  </Text>
                  <Text size="xs" color="$muted">
                    {t("qada.dangerZone.resetDescription")}
                  </Text>
                  <VStack gap="$1" marginTop="$2">
                    <Text size="xs" color="$muted">
                      {t("qada.dangerZone.willDelete")}
                    </Text>
                    {totalMissed > 0 && (
                      <Text size="xs" color="$danger">
                        •{" "}
                        {formatNumberToLocale(
                          t("qada.dangerZone.missedCount", { count: totalMissed })
                        )}
                      </Text>
                    )}
                    {totalCompleted > 0 && (
                      <Text size="xs" color="$danger">
                        •{" "}
                        {formatNumberToLocale(
                          t("qada.dangerZone.completedCount", { count: totalCompleted })
                        )}
                      </Text>
                    )}
                  </VStack>
                </VStack>

                <Text size="xs" color="$muted" textAlign="center">
                  {t("qada.resetWarning")}
                </Text>

                <HoldToConfirm
                  label={t("qada.resetAll")}
                  icon={RotateCcw}
                  busy={isResetting}
                  onConfirm={handleResetComplete}
                  screenReaderConfirm={{
                    title: t("qada.dangerZone.resetTitle"),
                    message: t("qada.dangerZone.resetDescription"),
                    confirmLabel: t("qada.reset"),
                    cancelLabel: t("common.cancel"),
                  }}
                />
              </VStack>
            )}
          </ScreenContent>
        </Box>
      )}
    </ScreenSky>
  );
};

export default QadaSettings;

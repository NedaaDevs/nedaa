import { AppLogger } from "@/utils/appLogger";
import { useState, type Dispatch, type SetStateAction } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import DateTimePicker from "@react-native-community/datetimepicker";

// Components
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { Card } from "@/components/ui/card";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { ErrorLine } from "@/components/ui/error-line";
import { TextAction } from "@/components/ui/text-action";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { MessageToast } from "@/components/feedback/MessageToast";
import { Section } from "@/components/ui/section";
import { SoundPicker } from "@/components/ui/sound-picker";
import { SwitchGroup } from "@/components/ui/switch-group";
import { addSoundSheet } from "@/components/AddCustomSoundModal";
import { NotificationAccessCallout } from "@/components/NotificationAccessCallout";

// Stores
import { useQadaStore } from "@/stores/qada";
import {
  QADA_LEAD_DAYS,
  QADA_REMINDER_TYPE,
  type QadaLeadDays,
  type QadaReminderType,
} from "@/constants/Qada";
import { useNotificationStore } from "@/stores/notification";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useLocationStore } from "@/stores/location";
import appStore, { useAppStore } from "@/stores/app";

// Utils
import { getSoundChoices, systemSoundChoice } from "@/utils/sound";
import { formatNumberToLocale } from "@/utils/number";
import {
  customDateFromPicker,
  customReminderPassed,
  earliestCustomDate,
  nextQadaReminder,
} from "@/utils/qadaNotificationScheduler";

// Hooks
import { useHaptic } from "@/hooks/useHaptic";
import { useFocusWhenUnblocked, useNotificationAccess } from "@/hooks/useNotificationAccess";
import { useLayoutFocus } from "@/hooks/useLayoutFocus";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SECTION_KIND } from "@/constants/Section";
import { PlatformType } from "@/enums/app";
import type { QadaNotificationConfig } from "@/types/notification";

// Icons
import { CalendarDays } from "lucide-react-native";

const log = AppLogger.create("qada");

// Keyed by type, so a type added to the constant cannot go without a row.
const REMINDER_TYPE_LABELS: Record<QadaReminderType, string> = {
  [QADA_REMINDER_TYPE.NONE]: "qada.settings.off",
  [QADA_REMINDER_TYPE.RAMADAN]: "qada.settings.beforeRamadan",
  [QADA_REMINDER_TYPE.CUSTOM]: "qada.settings.onDate",
};
const REMINDER_TYPES = Object.values(QADA_REMINDER_TYPE);

// Keyed by lead time, so a lead time added to the constant cannot go without a label.
const LEAD_LABELS: Record<QadaLeadDays, string> = {
  [QADA_LEAD_DAYS.WEEK]: "qada.settings.lead.week",
  [QADA_LEAD_DAYS.TWO_WEEKS]: "qada.settings.lead.twoWeeks",
  [QADA_LEAD_DAYS.MONTH]: "qada.settings.lead.month",
  [QADA_LEAD_DAYS.TWO_MONTHS]: "qada.settings.lead.twoMonths",
};
const PRESET_LEADS: number[] = Object.values(QADA_LEAD_DAYS);
const isPresetLead = (days: number): days is QadaLeadDays => PRESET_LEADS.includes(days);
// A stored lead time outside the presets is offered beside them, in order.
const leadChoices = (stored: number) =>
  isPresetLead(stored) ? PRESET_LEADS : [...PRESET_LEADS, stored].sort((a, b) => a - b);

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
  const hijriDaysOffset = useAppStore((state) => state.hijriDaysOffset);
  const notifications = useNotificationAccess();
  // Once allowed, the pressed button is gone; the reader lands on the form.
  const reminderTitle = useLayoutFocus();
  useFocusWhenUnblocked(notifications.blocked, reminderTitle.ref);

  // What the screen shows; each change is written as it is made.
  const [type, setType] = useState<QadaReminderType>(reminderType);
  const [lead, setLead] = useState(reminderDays);
  // Offered while none is stored; a reminder is booked only once it is written.
  const leadShown = lead || QADA_LEAD_DAYS.MONTH;
  const [leads] = useState(() => leadChoices(leadShown));
  const [date, setDate] = useState(customDate);
  const [hideCount, setHideCount] = useState(privacyMode);
  const [sound, setSound] = useState(settings.defaults.qada.sound);
  const [vibration, setVibration] = useState(settings.defaults.qada.vibration);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Where the iOS wheel rests; written only once the reader settles on it.
  const [draft, setDraft] = useState<Date | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  // When the reminder was last read against the clock: on open and on each change.
  const [checkedAt, setCheckedAt] = useState(() => new Date());

  // The phone's own sound first, then the bundled and custom ones.
  const soundChoices = [systemSoundChoice(t), ...getSoundChoices("qada", customSounds || [], t)];

  const dateShown = date
    ? formatNumberToLocale(
        new Date(date).toLocaleDateString(appStore.getState().locale, {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      )
    : t("qada.selectDate");
  // Read on the scheduler's clock: a passed date cannot fire as a one-time reminder.
  const datePassed = date !== null && customReminderPassed(date, timezone, checkedAt);
  // The reminder these choices book; none is previewed when none is booked.
  const reminder = nextQadaReminder(
    {
      enabled: settings.defaults.qada.enabled,
      type,
      leadDays: lead,
      customDate: date,
      hideCount,
    },
    remaining,
    { timezone, hijriDaysOffset, at: checkedAt },
    t
  );
  const earliestDate = earliestCustomDate(timezone);
  const pickerStart = date && new Date(date) >= earliestDate ? new Date(date) : earliestDate;
  const android = Platform.OS === PlatformType.ANDROID;

  // Shows the change at once; a failed write shows the kept value again and says so.
  const apply = async <T,>(
    show: Dispatch<SetStateAction<T>>,
    kept: () => T,
    to: T,
    write: () => Promise<boolean>
  ) => {
    show(to);
    if (await write()) return;
    // A later change keeps its own value.
    show((current) => (current === to ? kept() : current));
    MessageToast.showError(t("qada.saveFailed"));
  };

  // A failed write leaves the Qada store as it was; a rollback shows what it holds.
  // Notification defaults keep the value shown before the change: their store
  // takes the new value before the write that can fail.
  const storedQada = {
    reminderType: () => useQadaStore.getState().reminderType,
    lead: () => useQadaStore.getState().reminderDays,
    date: () => useQadaStore.getState().customDate,
    hideCount: () => useQadaStore.getState().privacyMode,
  };

  // A notification default reports a failed write by throwing.
  const writeDefault = async <F extends keyof QadaNotificationConfig>(
    field: F,
    value: QadaNotificationConfig[F]
  ) => {
    try {
      await useNotificationStore.getState().updateDefault("qada", field, value);
      return true;
    } catch (error) {
      log.e("Settings", "Error writing the notification default", error);
      return false;
    }
  };

  // The enabled flag goes first, so the write that schedules reads it.
  const writeType = async (next: QadaReminderType, heldDate: string | null) => {
    if (!(await writeDefault("enabled", next !== QADA_REMINDER_TYPE.NONE))) return false;
    const written = await updateSettings({
      reminder_type: next,
      ...(next === QADA_REMINDER_TYPE.RAMADAN && { reminder_days: leadShown }),
      ...(next === QADA_REMINDER_TYPE.CUSTOM && { custom_date: heldDate }),
    });
    // The flag follows the type still stored, which a quicker write may have changed.
    const stored = useQadaStore.getState().reminderType;
    if (!written) await writeDefault("enabled", stored !== QADA_REMINDER_TYPE.NONE);
    return written;
  };

  const chooseType = (next: QadaReminderType) => {
    if (next === type) return;
    // A passed date would fire every day, so the date type keeps a held date only while it is ahead.
    const at = new Date();
    setCheckedAt(at);
    const heldDate = date !== null && !customReminderPassed(date, timezone, at) ? date : null;
    if (next === QADA_REMINDER_TYPE.CUSTOM) setDate(heldDate);
    if (next === QADA_REMINDER_TYPE.RAMADAN) setLead(leadShown);
    // The picker belongs to the date type; it reopens on the stored date.
    setPickerOpen(false);
    setDraft(null);
    void apply(setType, storedQada.reminderType, next, () => writeType(next, heldDate));
  };

  const chooseLead = (days: number) => {
    if (days === lead) return;
    setCheckedAt(new Date());
    void apply(setLead, storedQada.lead, days, () => updateSettings({ reminder_days: days }));
  };

  const saveDate = (selected: Date) => {
    const picked = customDateFromPicker(selected);
    // The shown date is the latest asked for; the stored one lags a write in flight.
    if (picked === date) return;
    const at = new Date();
    setCheckedAt(at);
    if (customReminderPassed(picked, timezone, at)) {
      MessageToast.showError(t("qada.dateInPast"));
      return;
    }
    void apply(setDate, storedQada.date, picked, () => updateSettings({ custom_date: picked }));
  };

  // Closes the picker; writes the date given, if any.
  const closePicker = (settled: Date | null) => {
    setPickerOpen(false);
    setDraft(null);
    if (settled) saveDate(settled);
  };

  const handleDeleteAll = async () => {
    setIsResetting(true);
    try {
      if (!(await resetAll())) {
        MessageToast.showError(t("qada.saveFailed"));
        await hapticWarning();
        return;
      }
      await loadData();
      await hapticSuccess();
    } catch (error) {
      log.e("Settings", "Error resetting qada data", error);
      await hapticWarning();
    } finally {
      setIsResetting(false);
    }
  };

  const leadLabel = (days: number) =>
    isPresetLead(days)
      ? t(LEAD_LABELS[days])
      : formatNumberToLocale(t("qada.settings.leadDays", { count: days }));

  return (
    <ScreenSky>
      {/* The bar is window chrome: it stays above the scroll. */}
      <View style={{ paddingTop: insets.top }}>
        <SkyOccluder>
          <ScreenHeader variant="bar" title={t("qada.settings.title")} back />
        </SkyOccluder>
      </View>

      <BelowFixedBar>
        <SkyScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            <ScreenContent gap="$section" paddingTop="$6" paddingBottom="$8">
              {/* The reminder shows only when it can arrive; its stored values wait. */}
              <NotificationAccessCallout
                access={notifications}
                notAsked={t("alerts.permission.reminders.notAsked")}
                denied={t("alerts.permission.reminders.denied")}
              />
              {notifications.blocked ? null : (
                <>
                  <Section
                    title={t("qada.settings.reminder")}
                    kind={SECTION_KIND.LABEL}
                    titleFocus={reminderTitle}>
                    <ChoiceGroup
                      label={t("qada.settings.reminder")}
                      variant={LIST_ROW_VARIANT.GROUPED}>
                      {REMINDER_TYPES.map((value) => (
                        <ChoiceRow
                          key={value}
                          title={t(REMINDER_TYPE_LABELS[value])}
                          selected={type === value}
                          onPress={() => chooseType(value)}
                        />
                      ))}
                    </ChoiceGroup>

                    {type === QADA_REMINDER_TYPE.CUSTOM && (
                      <VStack gap="$2">
                        <ListGroup>
                          <ListRow
                            variant={LIST_ROW_VARIANT.GROUPED}
                            icon={CalendarDays}
                            title={t("qada.reminderDate")}
                            status={dateShown}
                            onPress={() => (pickerOpen ? closePicker(draft) : setPickerOpen(true))}
                          />
                        </ListGroup>
                        {datePassed && <ErrorLine message={t("qada.dateInPast")} announce />}

                        {pickerOpen && (
                          // iOS reports each stop of the wheel; Android's dialog reports its OK.
                          <DateTimePicker
                            value={draft ?? pickerStart}
                            minimumDate={earliestDate}
                            mode="date"
                            display="spinner"
                            locale={appStore.getState().locale}
                            onValueChange={(_event, selected) =>
                              android ? closePicker(selected) : setDraft(selected)
                            }
                            onDismiss={() => closePicker(null)}
                          />
                        )}
                        {pickerOpen && !android && (
                          <TextAction
                            label={t("common.confirm")}
                            onPress={() => closePicker(draft ?? pickerStart)}
                          />
                        )}
                      </VStack>
                    )}
                  </Section>

                  {type === QADA_REMINDER_TYPE.RAMADAN && (
                    <Section title={t("qada.settings.startReminding")} kind={SECTION_KIND.LABEL}>
                      <ChoiceGroup
                        label={t("qada.settings.startReminding")}
                        variant={LIST_ROW_VARIANT.GROUPED}>
                        {leads.map((days) => (
                          <ChoiceRow
                            key={days}
                            title={leadLabel(days)}
                            selected={leadShown === days}
                            onPress={() => chooseLead(days)}
                          />
                        ))}
                      </ChoiceGroup>
                    </Section>
                  )}

                  {type !== QADA_REMINDER_TYPE.NONE && (
                    <VStack gap="$2">
                      <ListGroup>
                        <SwitchGroup
                          variant={LIST_ROW_VARIANT.GROUPED}
                          label={t("qada.settings.hideCount")}
                          summary={t("qada.settings.hideCountSummary")}
                          value={hideCount}
                          onValueChange={(next) =>
                            void apply(setHideCount, storedQada.hideCount, next, () =>
                              updateSettings({ privacy_mode: next ? 1 : 0 })
                            )
                          }
                        />
                      </ListGroup>

                      {/* The reminder as it will read. */}
                      {reminder && (
                        <Card variant="outline" size="sm" gap="$1">
                          <Text size="xs" fontWeight="500" color="$muted">
                            {t("qada.notificationPreview")}
                          </Text>
                          <Text size="sm" color="$fg">
                            {reminder.content.body}
                          </Text>
                        </Card>
                      )}
                    </VStack>
                  )}

                  {type !== QADA_REMINDER_TYPE.NONE && (
                    <Section title={t("notification.soundAndVibration")} kind={SECTION_KIND.LABEL}>
                      <Card>
                        <SoundPicker
                          label={t("notification.sound")}
                          options={soundChoices}
                          addSheet={addSoundSheet}
                          value={sound}
                          onChange={(next) => {
                            const chosen = next as QadaNotificationConfig["sound"];
                            void apply(
                              setSound,
                              () => sound,
                              chosen,
                              () => writeDefault("sound", chosen)
                            );
                          }}
                        />
                      </Card>
                      <ListGroup>
                        <SwitchGroup
                          variant={LIST_ROW_VARIANT.GROUPED}
                          label={t("notification.vibration")}
                          value={vibration}
                          onValueChange={(next) =>
                            void apply(
                              setVibration,
                              () => vibration,
                              next,
                              () => writeDefault("vibration", next)
                            )
                          }
                        />
                      </ListGroup>
                    </Section>
                  )}
                </>
              )}

              {/* The last row: it ends the list rather than sitting over it. */}
              {(totalMissed > 0 || totalCompleted > 0) && (
                <VStack gap="$2">
                  <HoldToConfirm
                    label={t("qada.settings.deleteAll")}
                    busy={isResetting}
                    onConfirm={() => void handleDeleteAll()}
                    screenReaderConfirm={{
                      title: t("qada.settings.deleteAll"),
                      message: t("qada.dangerZone.resetDescription"),
                      confirmLabel: t("common.delete"),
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
                    {t("qada.resetWarning")}
                  </Text>
                </VStack>
              )}
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>
    </ScreenSky>
  );
};

export default QadaSettings;

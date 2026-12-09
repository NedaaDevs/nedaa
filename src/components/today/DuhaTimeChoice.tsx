import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { SEGMENTED_FORM, SegmentedChoice } from "@/components/ui/segmented-choice";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useNotificationStore } from "@/stores/notification";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { clockPeriod, deviceTimeZone } from "@/utils/date";
import { LTR_ISOLATE } from "@/utils/digits";
import { duhaWindow, timeInWindow } from "@/utils/otherTimingCalculations";
import { spokenClockTime } from "@/utils/spokenClockTime";

// Any minute: a stored one off the quarter hours selects no segment.
const MINUTE_OPTIONS: readonly number[] = [0, 15, 30, 45];
const NOON_HOUR = 12;

// Duha by hour and minute; a time outside Ishraq to Dhuhr is held still.
export const DuhaTimeChoice = ({ day }: { day: DayPrayerTimes }) => {
  const { t } = useTranslation();
  const duhaTime = useNotificationStore((state) => state.duhaTime);
  const updateDuhaTime = useNotificationStore((state) => state.updateDuhaTime);
  const locale = useAppStore((state) => state.locale);
  const use24HourTime = usePreferencesStore((state) => state.use24HourTime);
  const western = usePreferencesStore((state) => state.useWesternNumerals);

  const span = duhaWindow(day);
  if (!span) return null;

  // The scheduler places the hour on the device clock, so this does too.
  const inWindow = (hour: number, minute: number) => timeInWindow(span, hour, minute).inside;

  // Device-clock hours in window order, so a window past midnight lists them.
  const hours: number[] = [];
  for (const step = new Date(span.start); step <= span.end; step.setHours(step.getHours() + 1)) {
    hours.push(step.getHours());
  }
  if (span.end.getHours() !== hours[hours.length - 1]) hours.push(span.end.getHours());
  // A picked hour keeps the minute when it fits, else takes the first that does.
  const pickHour = (hour: number) => {
    const minute = inWindow(hour, duhaTime.minute)
      ? duhaTime.minute
      : (MINUTE_OPTIONS.find((option) => inWindow(hour, option)) ?? duhaTime.minute);
    void updateDuhaTime(hour, minute);
  };

  const allMorning = !use24HourTime && hours.every((hour) => hour < NOON_HOUR);
  // One caption cannot cover a row that reaches noon, so each hour marks itself.
  const hourText = (hour: number) => {
    const shown = use24HourTime ? `${hour}` : `${hour % NOON_HOUR || NOON_HOUR}`;
    return allMorning || use24HourTime ? shown : `${shown} ${clockPeriod(hour, locale)}`;
  };
  // The hours are the device's, so any one day in its zone gives the same words.
  const spokenHour = (hour: number) =>
    spokenClockTime(
      new Date(2000, 0, 1, hour),
      deviceTimeZone(),
      { locale, use24HourTime, western },
      t
    );
  // The colon is neutral: it would move to the far side in RTL.
  const minuteText = (minute: number) =>
    `${LTR_ISOLATE.OPEN}:${String(minute).padStart(2, "0")}${LTR_ISOLATE.CLOSE}`;

  const hourLabel = t("notification.otherTiming.duha.hourLabel");
  const minuteLabel = t("notification.otherTiming.duha.minuteLabel");

  return (
    <VStack gap="$3">
      <VStack gap="$1.5">
        <HStack gap="$1.5">
          <Text size="sm" typography="helper" color="$muted">
            {hourLabel}
          </Text>
          {allMorning ? (
            <Text size="sm" typography="helper" color="$muted">
              {t("notification.otherTiming.duha.am")}
            </Text>
          ) : null}
        </HStack>
        <SegmentedChoice
          form={SEGMENTED_FORM.COMPACT}
          options={hours}
          value={duhaTime.hour}
          onChange={pickHour}
          accessibilityLabel={hourLabel}
          label={hourText}
          spokenLabel={spokenHour}
          optionDisabled={(hour) => !MINUTE_OPTIONS.some((minute) => inWindow(hour, minute))}
        />
      </VStack>
      <VStack gap="$1.5">
        <Text size="sm" typography="helper" color="$muted">
          {minuteLabel}
        </Text>
        <SegmentedChoice
          options={MINUTE_OPTIONS}
          value={duhaTime.minute}
          onChange={(minute) => void updateDuhaTime(duhaTime.hour, minute)}
          accessibilityLabel={minuteLabel}
          label={minuteText}
          spokenLabel={(minute) => t("a11y.otherTiming.duhaMinute", { count: minute })}
          optionDisabled={(minute) => !inWindow(duhaTime.hour, minute)}
        />
      </VStack>
    </VStack>
  );
};

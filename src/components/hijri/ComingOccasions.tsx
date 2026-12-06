import { useMemo } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { ChevronLeft, ChevronRight } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  HIJRI_CALENDAR_PARAM,
  HIJRI_CALENDAR_SECTION,
  OCCASION_ROW_MIN_HEIGHT,
} from "@/constants/HijriCalendar";
import { useRTL } from "@/contexts/RTLContext";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import { useImportantDayFormat, type DayFigure } from "@/hooks/useImportantDayFormat";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import type { HijriDate } from "@/utils/date";
import { hijriDateParams, isTableYear } from "@/utils/hijriConverter";
import { upcomingImportantDays } from "@/utils/importantDays";

/** Where the list is drawn: Today shows the nearest few, the calendar all. */
export const OCCASIONS_SURFACE = { TODAY: "today", CALENDAR: "calendar" } as const;
export type OccasionsSurface = (typeof OCCASIONS_SURFACE)[keyof typeof OCCASIONS_SURFACE];

/** Test ids: the near-day chip, and the link's chevron by the way it points. */
export const OCCASIONS_PART = {
  CHIP: "occasions-chip",
  COUNTDOWN: "occasions-countdown",
  CHEVRON_LEFT: "occasions-chevron-left",
  CHEVRON_RIGHT: "occasions-chevron-right",
} as const;

/** The location's calendar day, which the list changes with. */
export const DAY_FORMAT = "yyyy-MM-dd";

/** How many occasions Today lists; its link opens the rest on the calendar. */
const TODAY_SHOWN = 2;

type Props =
  | { surface: typeof OCCASIONS_SURFACE.TODAY }
  // The calendar opens the date in place, so it takes the row's date itself.
  | { surface: typeof OCCASIONS_SURFACE.CALENDAR; onOpen: (date: HijriDate) => void };

// Midday stands for the whole day: a DST jump at midnight cannot move it.
const middayOf = (day: string, timezone: string) => fromZonedTime(`${day}T12:00`, timezone);

/** The days left: a word (in a chip when near), or the sentence with its number raised. */
const Countdown = ({ figure }: { figure: DayFigure }) => {
  if ("word" in figure) {
    const word = (
      <Text size="xl" fontWeight="700" color="$accentText">
        {figure.word}
      </Text>
    );
    return figure.chip ? (
      <Box
        testID={OCCASIONS_PART.CHIP}
        minHeight="$8"
        justifyContent="center"
        paddingHorizontal="$2.5"
        borderRadius="$chip"
        borderWidth={1.5}
        borderColor="$accent">
        {word}
      </Box>
    ) : (
      <Box testID={OCCASIONS_PART.COUNTDOWN} flexShrink={0}>
        {word}
      </Box>
    );
  }
  return (
    <HStack testID={OCCASIONS_PART.COUNTDOWN} flexShrink={0} alignItems="baseline" gap="$1">
      {figure.before !== "" && (
        <Text size="helper" fontWeight="500" color="$muted">
          {figure.before}
        </Text>
      )}
      <Text size="heading" fontWeight="600" numeric color="$accentText">
        {figure.value}
      </Text>
      {figure.after !== "" && (
        <Text size="helper" fontWeight="500" color="$muted">
          {figure.after}
        </Text>
      )}
    </HStack>
  );
};

/** The landmark occasions to come, soonest first; a row opens its date. */
export const ComingOccasions = (props: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const text = useHijriCalendarText();
  const { remainingLabel, dayFigure } = useImportantDayFormat();
  const now = useTodayClock();
  const timezone = useLocationStore((state) => state.locationDetails.timezone);
  const hijriDaysOffset = useAppStore((state) => state.hijriDaysOffset);
  const onToday = props.surface === OCCASIONS_SURFACE.TODAY;

  // Keyed by the day, so a minute tick reuses the list and midnight renews it.
  const day = formatInTimeZone(now, timezone, DAY_FORMAT);
  const occasions = useMemo(() => {
    const midday = middayOf(day, timezone);
    // The calendar cannot open a date past its table, so none is offered.
    const all = upcomingImportantDays({ timezone, hijriDaysOffset, now: midday }).filter(
      (occasion) => isTableYear(occasion.hijriYear)
    );
    return onToday ? all.slice(0, TODAY_SHOWN) : all;
  }, [day, timezone, hijriDaysOffset, onToday]);

  if (occasions.length === 0) return null;

  const toCalendar = (params: Record<string, string>) =>
    router.push({ pathname: BACK_DESTINATION.HIJRI_CALENDAR.href, params });
  const open =
    props.surface === OCCASIONS_SURFACE.CALENDAR
      ? props.onOpen
      : (date: HijriDate) => toCalendar(hijriDateParams(date));
  const join = (parts: string[]) =>
    parts.reduce((first, second) => t("a11y.join", { first, second }));

  return (
    <VStack
      borderRadius="$card"
      backgroundColor="$surface"
      borderWidth={1}
      borderColor="$track"
      overflow="hidden">
      <HStack
        alignItems="center"
        justifyContent="space-between"
        gap="$2"
        minHeight="$12"
        paddingStart="$4"
        paddingEnd="$1"
        borderBottomWidth={1}
        borderColor="$track">
        <Text accessibilityRole="header" size="label" fontWeight="600" color="$fg" flexShrink={1}>
          {t("importantDays.upcoming")}
        </Text>
        {onToday && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("a11y.importantDays.calendarLink")}
            accessibilityHint={t("a11y.opens", { name: t("hijriCalendar.title") })}
            onPress={() =>
              toCalendar({ [HIJRI_CALENDAR_PARAM.SECTION]: HIJRI_CALENDAR_SECTION.OCCASIONS })
            }
            flexDirection="row"
            alignItems="center"
            gap="$1"
            paddingHorizontal="$2"
            borderRadius="$control">
            <Text size="sm" fontWeight="600" color="$accentText">
              {t("importantDays.calendarLink")}
            </Text>
            <Box testID={isRTL ? OCCASIONS_PART.CHEVRON_LEFT : OCCASIONS_PART.CHEVRON_RIGHT}>
              <Icon as={isRTL ? ChevronLeft : ChevronRight} size="sm" color="$accentText" />
            </Box>
          </Pressable>
        )}
      </HStack>
      {occasions.map((occasion, index) => {
        const name = t(occasion.i18nKey);
        const date = {
          year: occasion.hijriYear,
          month: occasion.hijriMonth,
          day: occasion.hijriDay,
        };
        const gregorian = text.gregorianDate(occasion.expectedGregorian);
        return (
          <Pressable
            key={occasion.id}
            accessibilityRole="button"
            accessibilityLabel={join([
              name,
              text.hijriDate(date, text.digits(date.year)),
              gregorian,
              remainingLabel(occasion.daysRemaining),
            ])}
            accessibilityHint={t(
              onToday ? "a11y.importantDays.showOnCalendar" : "a11y.importantDays.showAbove"
            )}
            onPress={() => open(date)}
            flexDirection="row"
            alignItems="center"
            gap="$3"
            minHeight={OCCASION_ROW_MIN_HEIGHT}
            paddingVertical="$2"
            paddingHorizontal="$4"
            borderTopWidth={index > 0 ? 1 : 0}
            borderColor="$track">
            <VStack flex={1}>
              <Text size="lg" fontWeight="600" color="$fg">
                {name}
              </Text>
              <Text size="helper" color="$muted">
                {`${text.hijriDate(date, text.yearAh(date.year))} · ${gregorian}`}
              </Text>
            </VStack>
            <Countdown figure={dayFigure(occasion.daysRemaining)} />
          </Pressable>
        );
      })}
    </VStack>
  );
};

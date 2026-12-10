import { useMemo } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { ChevronLeft, ChevronRight } from "lucide-react-native";

import { OCCASION_ROW_PART, OccasionRow } from "@/components/hijri/OccasionRow";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HIJRI_CALENDAR_PARAM, HIJRI_CALENDAR_SECTION } from "@/constants/HijriCalendar";
import { useRTL } from "@/contexts/RTLContext";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import type { HijriDate } from "@/utils/date";
import { hijriDateParams, isTableYear } from "@/utils/hijriConverter";
import { upcomingImportantDays } from "@/utils/importantDays";

/** Where the list is drawn: Today shows the nearest few, the calendar all. */
export const OCCASIONS_SURFACE = { TODAY: "today", CALENDAR: "calendar" } as const;
export type OccasionsSurface = (typeof OCCASIONS_SURFACE)[keyof typeof OCCASIONS_SURFACE];

/** Test ids: the row's countdown, today's row, and the link's chevron by the way it points. */
export const OCCASIONS_PART = {
  ...OCCASION_ROW_PART,
  TODAY_ROW: "occasions-today-row",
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

/** The landmark occasions from the location's today on, soonest first. */
const useUpcoming = () => {
  const now = useTodayClock();
  const timezone = useLocationStore((state) => state.locationDetails.timezone);
  const hijriDaysOffset = useAppStore((state) => state.hijriDaysOffset);

  // Keyed by the day, so a minute tick reuses the list and midnight renews it.
  const day = formatInTimeZone(now, timezone, DAY_FORMAT);
  return useMemo(() => {
    const midday = middayOf(day, timezone);
    // The calendar cannot open a date past its table, so none is offered.
    return upcomingImportantDays({ timezone, hijriDaysOffset, now: midday }).filter((occasion) =>
      isTableYear(occasion.hijriYear)
    );
  }, [day, timezone, hijriDaysOffset]);
};

const toCalendar = (params: Record<string, string>) =>
  router.push({ pathname: BACK_DESTINATION.HIJRI_CALENDAR.href, params });

const toDate = (date: HijriDate) => toCalendar(hijriDateParams(date));

/**
 * Today's occasions under Today's cards, drawn as the calendar draws them.
 * Every one that falls today gets its row: the list's days fall on distinct
 * dates now, and one added on a date already listed must still show.
 */
export const TodayOccasion = () => {
  const { t } = useTranslation();
  const today = useUpcoming().filter((coming) => coming.daysRemaining === 0);
  if (today.length === 0) return null;

  return (
    <ListGroup>
      {today.map((occasion) => (
        <OccasionRow
          key={occasion.id}
          testID={OCCASIONS_PART.TODAY_ROW}
          occasion={occasion}
          hint={t("a11y.importantDays.showOnCalendar")}
          onOpen={toDate}
        />
      ))}
    </ListGroup>
  );
};

/** The landmark occasions to come, soonest first; a row opens its date. */
export const ComingOccasions = (props: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const upcoming = useUpcoming();
  const onToday = props.surface === OCCASIONS_SURFACE.TODAY;

  // Today draws today's occasion in its own row under the cards.
  const occasions = onToday
    ? upcoming.filter((occasion) => occasion.daysRemaining > 0).slice(0, TODAY_SHOWN)
    : upcoming;

  if (occasions.length === 0) return null;
  const open = props.surface === OCCASIONS_SURFACE.CALENDAR ? props.onOpen : toDate;
  const hint = t(onToday ? "a11y.importantDays.showOnCalendar" : "a11y.importantDays.showAbove");

  return (
    <ListGroup>
      <HStack
        key="header"
        alignItems="center"
        justifyContent="space-between"
        gap="$2"
        minHeight="$12"
        paddingStart="$4"
        paddingEnd="$1">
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
      {occasions.map((occasion) => (
        <OccasionRow key={occasion.id} occasion={occasion} hint={hint} onOpen={open} />
      ))}
    </ListGroup>
  );
};

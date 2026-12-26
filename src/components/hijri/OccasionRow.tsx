import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Pill } from "@/components/ui/pill";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { OCCASION_ROW_MIN_HEIGHT } from "@/constants/HijriCalendar";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import { useImportantDayFormat, type DayFigure } from "@/hooks/useImportantDayFormat";
import type { HijriDate } from "@/utils/date";
import type { UpcomingImportantDay } from "@/utils/importantDays";

/** Test ids: the near-day chip and a farther count. */
export const OCCASION_ROW_PART = {
  CHIP: "occasions-chip",
  COUNTDOWN: "occasions-countdown",
} as const;

/**
 * The days left. Today and Tomorrow take the accent chip; a farther count is
 * drawn in ink at label size, so it does not compete with the next prayer.
 */
const DaysLeft = ({ figure }: { figure: DayFigure }) => {
  if ("word" in figure) {
    return figure.chip ? (
      <Pill testID={OCCASION_ROW_PART.CHIP}>{figure.word}</Pill>
    ) : (
      <Box testID={OCCASION_ROW_PART.COUNTDOWN} flexShrink={0}>
        <Text size="label" fontWeight="600" color="$fg">
          {figure.word}
        </Text>
      </Box>
    );
  }
  return (
    <HStack testID={OCCASION_ROW_PART.COUNTDOWN} flexShrink={0} alignItems="baseline" gap="$1">
      {figure.before !== "" && (
        <Text size="helper" fontWeight="500" color="$muted">
          {figure.before}
        </Text>
      )}
      <Text size="label" fontWeight="600" numeric color="$fg">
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

type FrameProps = Pick<
  ComponentProps<typeof Pressable>,
  "testID" | "accessibilityLabel" | "accessibilityHint" | "onPress"
> & {
  title: string;
  /** The line under the title. */
  line: string;
  trailing?: ReactNode;
};

/** The row Today draws in the occasions' place: a title, a line, one tap. */
export const OccasionRowFrame = ({ title, line, trailing, ...press }: FrameProps) => (
  <Pressable
    accessibilityRole="button"
    flexDirection="row"
    alignItems="center"
    gap="$3"
    minHeight={OCCASION_ROW_MIN_HEIGHT}
    paddingVertical="$2"
    paddingHorizontal="$4"
    {...press}>
    <VStack flex={1}>
      <Text size="lg" fontWeight="600" color="$fg">
        {title}
      </Text>
      <Text size="helper" color="$muted">
        {line}
      </Text>
    </VStack>
    {trailing}
  </Pressable>
);

type Props = {
  occasion: UpcomingImportantDay;
  /** What a tap does here: open the date on the calendar, or show it above. */
  hint: string;
  onOpen: (date: HijriDate) => void;
  testID?: string;
};

/** One occasion: its name, its dates and the days left; a tap opens its date. */
export const OccasionRow = ({ occasion, hint, onOpen, testID }: Props) => {
  const { t } = useTranslation();
  const text = useHijriCalendarText();
  const { remainingLabel, dayFigure } = useImportantDayFormat();

  const name = t(occasion.i18nKey);
  const date = { year: occasion.hijriYear, month: occasion.hijriMonth, day: occasion.hijriDay };
  const gregorian = text.gregorianDate(occasion.expectedGregorian);
  const label = [
    name,
    text.hijriDate(date, text.digits(date.year)),
    gregorian,
    remainingLabel(occasion.daysRemaining),
  ].reduce((first, second) => t("a11y.join", { first, second }));

  return (
    <OccasionRowFrame
      testID={testID}
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={() => onOpen(date)}
      title={name}
      line={`${text.hijriDate(date, text.yearAh(date.year))} · ${gregorian}`}
      trailing={<DaysLeft figure={dayFigure(occasion.daysRemaining)} />}
    />
  );
};

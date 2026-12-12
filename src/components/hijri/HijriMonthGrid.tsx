import { useTranslation } from "react-i18next";

import { ObservanceGlyph } from "@/components/hijri/ObservanceGlyph";
import { TodayMark } from "@/components/hijri/TodayMark";
import { Box } from "@/components/ui/box";
import { Divider } from "@/components/ui/divider";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { useElevationShadow } from "@/components/ui/material/edge";
import { MoonGlyph } from "@/components/ui/sky-background/MoonGlyph";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  DAY_CELL_HEIGHT,
  DAYS_PER_WEEK,
  HIJRI_CALENDAR_TEST_ID,
  RECOMMENDED_RING_WIDTH,
  WEEKDAYS,
} from "@/constants/HijriCalendar";
import { ELEVATION_LEVEL } from "@/constants/Elevation";
import { MOON_GLYPH_VARIANT } from "@/constants/MoonPhase";
import { OBSERVANCE_MARK } from "@/constants/ObservanceMarks";
import { ObservanceClass } from "@/enums/observances";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import type { MonthCell, MonthGrid } from "@/utils/hijriMonthGrid";
import { isSightingDay } from "@/utils/moonPhase";
import { cellMarks } from "@/utils/observances";

const NIGHT_MARK_SIZE = 13;
const SIGHTING_SIZE = 12;
/** The numeral's ink on the not-permitted square. */
const ON_FILL = "$bg";
// A share of the row, not of the free space, so a short week stays under its weekdays.
const COLUMN_WIDTH = `${100 / DAYS_PER_WEEK}%` as const;

type Props = {
  grid: MonthGrid;
  todayDay: number | null;
  selectedDay: number | null;
  onSelect: (cell: MonthCell) => void;
};

type CellProps = {
  cell: MonthCell;
  label: string;
  numeral: string;
  dateLine: string;
  /** The selected cell's shadow, shared by every cell of the grid. */
  lift: string | undefined;
  isToday: boolean;
  isSelected: boolean;
  onSelect: (cell: MonthCell) => void;
};

const DayCell = ({
  cell,
  label,
  numeral,
  dateLine,
  lift,
  isToday,
  isSelected,
  onSelect,
}: CellProps) => {
  const marks = cellMarks(cell.observances);
  const forbidden = marks.includes(ObservanceClass.FASTING_FORBIDDEN);
  const recommended = marks.includes(ObservanceClass.RECOMMENDED_FAST);
  const first = cell.gregorian.getDate() === 1;

  return (
    <Pressable
      width={COLUMN_WIDTH}
      minHeight={DAY_CELL_HEIGHT}
      alignItems="center"
      paddingTop="$tight"
      paddingBottom="$tight"
      borderRadius="$control"
      backgroundColor={isSelected ? "$raised" : "transparent"}
      style={isSelected ? { boxShadow: lift } : undefined}
      onPress={() => onSelect(cell)}
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={label}>
      {isSelected && (
        <Box
          position="absolute"
          inset={0}
          borderRadius="$control"
          borderWidth={2}
          borderColor="$fg"
          pointerEvents="none"
        />
      )}
      {marks.includes(ObservanceClass.NIGHT_WORSHIP) && (
        <Box position="absolute" top="$0.5" end="$0.5">
          <ObservanceGlyph observanceClass={ObservanceClass.NIGHT_WORSHIP} size={NIGHT_MARK_SIZE} />
        </Box>
      )}
      <Box
        width="$9"
        height="$9"
        alignItems="center"
        justifyContent="center"
        borderRadius={forbidden ? "$chip" : "$pill"}
        backgroundColor={
          forbidden ? OBSERVANCE_MARK[ObservanceClass.FASTING_FORBIDDEN].color : "transparent"
        }
        borderWidth={recommended ? RECOMMENDED_RING_WIDTH : 0}
        borderColor={OBSERVANCE_MARK[ObservanceClass.RECOMMENDED_FAST].color}>
        {/* Today's disc sits inside any ring or square. */}
        {isToday ? (
          <TodayMark label={numeral} scale="DAY" />
        ) : (
          <Text size="xl" fontWeight="600" color={forbidden ? ON_FILL : "$fg"} numeric>
            {numeral}
          </Text>
        )}
      </Box>
      {/* The Hijri numeral leads; the Gregorian date is the quieter second line. */}
      <Text
        size="helper"
        fontWeight={first ? "600" : "500"}
        color={first ? "$fg" : "$mutedSky"}
        textAlign="center"
        numeric
        // At the largest text sizes "1 Dec" wraps rather than losing its month.
        numberOfLines={2}
        adjustsFontSizeToFit>
        {dateLine}
      </Text>
      {/* The crescent is sought on the 29th's evening; no other day carries a moon. */}
      {isSightingDay(cell.hijriDay) && (
        <Box position="absolute" top="$0.5" start="$0.5">
          <MoonGlyph variant={MOON_GLYPH_VARIANT.SIGHTING} size={SIGHTING_SIZE} />
        </Box>
      )}
    </Pressable>
  );
};

/** The weekday row, then the month's days. */
export const HijriMonthGrid = ({ grid, todayDay, selectedDay, onSelect }: Props) => {
  const { t } = useTranslation();
  const text = useHijriCalendarText();
  const lift = useElevationShadow(ELEVATION_LEVEL.E1);
  const weekdayNames = t("weekdaysShort", { returnObjects: true }) as string[];

  // Columns run from the first weekday in logical order; React Native mirrors
  // the row under RTL, so reversing them here would draw the week backwards.
  const columns = WEEKDAYS.map(
    (i) => (grid.cells[0].weekday - grid.leadingPad + i + DAYS_PER_WEEK) % DAYS_PER_WEEK
  );
  const rows = Math.ceil((grid.leadingPad + grid.cells.length) / DAYS_PER_WEEK);
  const cellAt = (row: number, column: number) =>
    grid.cells[row * DAYS_PER_WEEK + column - grid.leadingPad] ?? null;

  return (
    <VStack>
      <HStack marginTop="$stack" paddingBottom="$1.5">
        {columns.map((weekday) => (
          <Text
            key={weekday}
            testID={HIJRI_CALENDAR_TEST_ID.WEEKDAY}
            width={COLUMN_WIDTH}
            textAlign="center"
            size="sm"
            fontWeight="600"
            color="$mutedSky"
            numberOfLines={1}
            adjustsFontSizeToFit>
            {weekdayNames[weekday]}
          </Text>
        ))}
      </HStack>
      <Divider />

      <VStack marginTop="$tight">
        {Array.from({ length: rows }, (_, row) => (
          <HStack key={row}>
            {columns.map((weekday, column) => {
              const cell = cellAt(row, column);
              if (!cell)
                return <Box key={weekday} width={COLUMN_WIDTH} minHeight={DAY_CELL_HEIGHT} />;
              const isToday = cell.hijriDay === todayDay;
              // A Hijri month spans two Gregorian ones, so the 1st names its month.
              const dateLine =
                cell.gregorian.getDate() === 1
                  ? text.dated(cell.gregorian, "d MMM")
                  : text.digits(cell.gregorian.getDate());
              return (
                <DayCell
                  key={weekday}
                  cell={cell}
                  label={text.cellLabel(cell, grid.month, isToday)}
                  numeral={text.digits(cell.hijriDay)}
                  dateLine={dateLine}
                  lift={lift}
                  isToday={isToday}
                  isSelected={cell.hijriDay === selectedDay}
                  onSelect={onSelect}
                />
              );
            })}
          </HStack>
        ))}
      </VStack>
    </VStack>
  );
};

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { DatePartPicker, type DatePartColumn } from "@/components/hijri/DatePartPicker";
import { Button } from "@/components/ui/button";
import { ErrorLine } from "@/components/ui/error-line";
import { SpokenStatus } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { DATE_PART, HIJRI_CONVERTER_TEST_ID, type DatePart } from "@/constants/HijriConverter";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import type { HijriDate } from "@/utils/date";
import {
  daysInGregorianMonth,
  hijriDayOfGregorian,
  hijriRange,
  isSameDay,
  withDatePart,
  yearOfMonthStep,
  type YearMonthDay,
} from "@/utils/hijriConverter";

const MONTHS_PER_YEAR = 12;
/** The day, month and year columns' shares of the row. */
const COLUMN_FLEX = { [DATE_PART.DAY]: 0.8, [DATE_PART.MONTH]: 1.7, [DATE_PART.YEAR]: 1 };

type Props = {
  /** The Gregorian date the picker opens on. */
  start: YearMonthDay;
  offset: number;
  /** The Hijri day the calendar already shows, or null. */
  shownDay: HijriDate | null;
  /** Shows the Hijri day the picked date falls on. */
  onShow: (day: HijriDate) => void;
};

/** Noon, so the written date never slips a day across a time change. */
const noonOf = ({ year, month, day }: YearMonthDay) => new Date(year, month - 1, day, 12);

/** A Gregorian date set by its parts, with the Hijri day it falls on. */
export const GregorianJump = ({ start, offset, shownDay, onShow }: Props) => {
  const { t } = useTranslation();
  const text = useHijriCalendarText();
  const [picked, setPicked] = useState({ date: start, clamped: false });
  // Off until the reader changes a part, so opening the panel says nothing.
  const [changed, setChanged] = useState(false);
  // A new start, from the calendar moving, replaces the reader's edits.
  const [from, setFrom] = useState(start);
  if (!isSameDay(from, start)) {
    setFrom(start);
    setPicked({ date: start, clamped: false });
    setChanged(false);
  }

  const { year, month, day } = picked.date;
  const range = hijriRange(offset);
  const hijri = hijriDayOfGregorian(picked.date, offset);
  const date = noonOf(picked.date);
  const shown = hijri !== null && shownDay !== null && isSameDay(hijri, shownDay);
  const canShow = hijri !== null && !shown;
  // A held button says why it is held.
  const showHint =
    hijri === null
      ? t("a11y.hijriCalendar.jump.showDayOutside")
      : shown
        ? t("a11y.hijriCalendar.jump.showDayShown")
        : undefined;

  const years = { min: range.first.getFullYear(), max: range.last.getFullYear() };

  // The month column comes round only where the year it carries into is in range.
  const monthWraps = [1, MONTHS_PER_YEAR].every(
    (to) => yearOfMonthStep(picked.date, to, MONTHS_PER_YEAR, years) !== null
  );

  const onChange = (part: DatePart, value: number) => {
    const stepYear =
      part === DATE_PART.MONTH ? yearOfMonthStep(picked.date, value, MONTHS_PER_YEAR, years) : year;
    if (stepYear === null) return;
    setChanged(true);
    setPicked(withDatePart({ ...picked.date, year: stepYear }, part, value, daysInGregorianMonth));
  };

  const monthName = (value: number) => text.dated(new Date(2000, value - 1, 1), "MMMM");
  const columns: DatePartColumn[] = [
    {
      part: DATE_PART.DAY,
      label: t("hijriConverter.day"),
      value: day,
      min: 1,
      max: daysInGregorianMonth(year, month),
      shown: text.digits(day),
      spoken: text.digits(day),
      wrap: true,
      flex: COLUMN_FLEX[DATE_PART.DAY],
    },
    {
      part: DATE_PART.MONTH,
      label: t("hijriConverter.month"),
      value: month,
      min: 1,
      max: MONTHS_PER_YEAR,
      shown: monthName(month),
      spoken: monthName(month),
      wrap: monthWraps,
      flex: COLUMN_FLEX[DATE_PART.MONTH],
    },
    {
      part: DATE_PART.YEAR,
      label: t("hijriConverter.year"),
      value: year,
      min: years.min,
      max: years.max,
      shown: text.digits(year),
      spoken: text.digits(year),
      wrap: false,
      flex: COLUMN_FLEX[DATE_PART.YEAR],
    },
  ];

  const spokenTitle = hijri && text.dateTitle(date, hijri, text.spokenYearAh(hijri.year));

  return (
    <VStack gap="$stack">
      <DatePartPicker
        columns={columns}
        onChange={onChange}
        note={
          picked.clamped
            ? t("hijriConverter.monthDays", { count: daysInGregorianMonth(year, month) })
            : null
        }
      />

      {hijri ? (
        <VStack testID={HIJRI_CONVERTER_TEST_ID.RESULT} gap="$0.5">
          <Text size="sm" fontWeight="600" color="$muted">
            {t("hijriConverter.fallsOn")}
          </Text>
          <Text size="xl" bold color="$fg" selectable accessibilityLabel={spokenTitle ?? undefined}>
            {text.dateTitle(date, hijri, text.yearAh(hijri.year))}
          </Text>
        </VStack>
      ) : (
        <ErrorLine
          testID={HIJRI_CONVERTER_TEST_ID.OUT_OF_RANGE}
          message={t("hijriConverter.outOfRange", {
            first: text.gregorianDate(range.first),
            last: text.gregorianDate(range.last),
          })}
          announce
        />
      )}
      <SpokenStatus
        message={
          changed && spokenTitle ? t("hijriConverter.a11y.result", { date: spokenTitle }) : null
        }
      />

      <Button
        intent="primary"
        disabled={!canShow}
        onPress={() => canShow && onShow(hijri)}
        accessibilityLabel={t("hijriCalendar.jump.showDay")}
        accessibilityHint={showHint}>
        <Button.Text>{t("hijriCalendar.jump.showDay")}</Button.Text>
      </Button>
    </VStack>
  );
};

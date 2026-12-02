import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { formatInTimeZone } from "date-fns-tz";
import { SlidersHorizontal } from "lucide-react-native";

import { ConversionResult, type Conversion } from "@/components/hijri/ConversionResult";
import { DatePartPicker, type DatePartColumn } from "@/components/hijri/DatePartPicker";
import { HijriNote, SightingNote } from "@/components/hijri/HijriNote";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HIJRI_MONTHS_PER_YEAR, HIJRI_YEAR_MAX, HIJRI_YEAR_MIN } from "@/constants/Hijri";
import {
  CONVERSION_DIRECTION,
  CONVERSION_DIRECTIONS,
  COPY_STATE,
  DATE_PART,
  type ConversionDirection,
  type CopyState,
  type DatePart,
} from "@/constants/HijriConverter";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { HijriNative, type HijriDate } from "@/utils/date";
import { HIJRI_NO_OFFSET, hijriAdjustmentLabel } from "@/utils/hijriAdjustment";
import {
  daysInGregorianMonth,
  daysInHijriMonth,
  gregorianOfHijri,
  hijriDateParams,
  hijriOfGregorian,
  hijriRange,
  readHijriDateParams,
  withDatePart,
  type YearMonthDay,
} from "@/utils/hijriConverter";

const MONTHS_PER_YEAR = 12;
/** The day, month and year columns' shares of the row. */
const COLUMN_FLEX = { [DATE_PART.DAY]: 0.8, [DATE_PART.MONTH]: 1.7, [DATE_PART.YEAR]: 1 };

type Picked = { date: YearMonthDay; clamped: boolean };

/** Noon, for writing the date; midnight, for comparing whole days with the range. */
const dateOf = ({ year, month, day }: YearMonthDay) => new Date(year, month - 1, day, 12);
const dayOf = ({ year, month, day }: YearMonthDay) => new Date(year, month - 1, day);

/** A date outside the table opens on the table's nearest day. */
const inTable = (date: HijriDate): HijriDate => {
  if (date.year < HIJRI_YEAR_MIN) return { year: HIJRI_YEAR_MIN, month: 1, day: 1 };
  if (date.year > HIJRI_YEAR_MAX) {
    const month = HIJRI_MONTHS_PER_YEAR;
    return { year: HIJRI_YEAR_MAX, month, day: daysInHijriMonth(HIJRI_YEAR_MAX, month) };
  }
  return date;
};

/** A Hijri date turned into a Gregorian one, or the other way. */
const HijriConverterScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const text = useHijriCalendarText();
  const offset = useAppStore((s) => s.hijriDaysOffset);
  const timezone = useLocationStore((s) => s.locationDetails.timezone);
  const now = useTodayClock();
  // One range for both directions and the range text, the offset applied.
  const range = hijriRange(offset);

  const [direction, setDirection] = useState<ConversionDirection>(
    CONVERSION_DIRECTION.HIJRI_TO_GREGORIAN
  );
  // Each direction keeps its own date, so switching back finds it unchanged.
  const [hijri, setHijri] = useState<Picked>(() => {
    const carried = readHijriDateParams(params);
    if (carried) return { date: carried, clamped: false };
    const calculated = HijriNative.fromTimestamp(now.getTime() / 1000, timezone);
    const today = offset === HIJRI_NO_OFFSET ? calculated : HijriNative.addDays(calculated, offset);
    return { date: inTable(today), clamped: false };
  });
  const [gregorian, setGregorian] = useState<Picked>(() => {
    const [year, month, day] = formatInTimeZone(now, timezone, "yyyy-M-d").split("-").map(Number);
    return { date: { year, month, day }, clamped: false };
  });
  const [copyState, setCopyState] = useState<CopyState>(COPY_STATE.IDLE);
  // Each copy and each change takes the next id; only the latest copy settles.
  const copyRequest = useRef(0);
  const forgetCopy = () => {
    copyRequest.current += 1;
    setCopyState(COPY_STATE.IDLE);
  };
  const [changed, setChanged] = useState(false);

  const toGregorian = direction === CONVERSION_DIRECTION.HIJRI_TO_GREGORIAN;
  const picked = toGregorian ? hijri : gregorian;

  const convert = (): (Conversion & { hijri: HijriDate }) | null => {
    if (toGregorian) {
      const date = gregorianOfHijri(hijri.date, offset);
      if (date < range.first || date > range.last) return null;
      const main = text.gregorianTitle(date);
      return {
        main,
        spokenMain: main,
        sub: text.hijriDate(hijri.date, text.yearAh(hijri.date.year)),
        spokenSub: text.hijriDate(hijri.date, text.spokenYearAh(hijri.date.year)),
        hijri: hijri.date,
      };
    }
    const day = dayOf(gregorian.date);
    if (day < range.first || day > range.last) return null;
    const date = dateOf(gregorian.date);
    const shown = hijriOfGregorian(gregorian.date, offset);
    return {
      main: text.dateTitle(date, shown, text.yearAh(shown.year)),
      spokenMain: text.dateTitle(date, shown, text.spokenYearAh(shown.year)),
      sub: text.gregorianDate(date),
      spokenSub: text.gregorianDate(date),
      hijri: shown,
    };
  };
  const conversion = convert();

  // A copy belongs to the result it was made from, so any change forgets it.
  const onChange = (part: DatePart, value: number) => {
    setChanged(true);
    forgetCopy();
    if (toGregorian) setHijri(withDatePart(hijri.date, part, value, daysInHijriMonth));
    else setGregorian(withDatePart(gregorian.date, part, value, daysInGregorianMonth));
  };

  const onCopy = () => {
    if (!conversion) return;
    copyRequest.current += 1;
    const request = copyRequest.current;
    const settle = (state: CopyState) => {
      if (request === copyRequest.current) setCopyState(state);
    };
    Clipboard.setStringAsync(conversion.main).then(
      (ok) => settle(ok ? COPY_STATE.COPIED : COPY_STATE.FAILED),
      () => settle(COPY_STATE.FAILED)
    );
  };

  const { year, month, day } = picked.date;
  const monthName = (value: number) =>
    toGregorian ? text.monthName(value) : text.dated(new Date(2000, value - 1, 1), "MMMM");
  const columns: DatePartColumn[] = [
    {
      part: DATE_PART.DAY,
      label: t("hijriConverter.day"),
      value: day,
      min: 1,
      max: toGregorian ? daysInHijriMonth(year, month) : daysInGregorianMonth(year, month),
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
      max: toGregorian ? HIJRI_MONTHS_PER_YEAR : MONTHS_PER_YEAR,
      shown: monthName(month),
      spoken: monthName(month),
      wrap: true,
      flex: COLUMN_FLEX[DATE_PART.MONTH],
    },
    {
      part: DATE_PART.YEAR,
      label: t("hijriConverter.year"),
      value: year,
      min: toGregorian ? HIJRI_YEAR_MIN : range.first.getFullYear(),
      max: toGregorian ? HIJRI_YEAR_MAX : range.last.getFullYear(),
      shown: text.digits(year),
      spoken: text.digits(year),
      wrap: false,
      flex: COLUMN_FLEX[DATE_PART.YEAR],
    },
  ];

  return (
    <ScreenSky>
      <SkyScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <SkyOccluder column>
          <ScreenHeader
            title={t("tools.hijriConverter.title")}
            back={{ fallback: BACK_DESTINATION.TOOLS }}
          />
        </SkyOccluder>

        <ScreenContent paddingBottom="$section">
          <VStack gap="$group">
            <SkyOccluder>
              <SegmentedChoice
                options={CONVERSION_DIRECTIONS}
                value={direction}
                onChange={(next) => {
                  setChanged(true);
                  forgetCopy();
                  setHijri((current) => ({ ...current, clamped: false }));
                  setGregorian((current) => ({ ...current, clamped: false }));
                  setDirection(next);
                }}
                accessibilityLabel={t("hijriConverter.direction")}
                label={(option) =>
                  option === CONVERSION_DIRECTION.HIJRI_TO_GREGORIAN
                    ? t("hijriConverter.hijriToGregorian")
                    : t("hijriConverter.gregorianToHijri")
                }
              />
            </SkyOccluder>

            <DatePartPicker
              title={
                toGregorian ? t("hijriConverter.hijriDate") : t("hijriConverter.gregorianDate")
              }
              columns={columns}
              onChange={onChange}
              note={
                toGregorian && hijri.clamped
                  ? t("hijriConverter.monthDays", { count: daysInHijriMonth(year, month) })
                  : null
              }
            />

            <ConversionResult
              conversion={conversion}
              outOfRange={t("hijriConverter.outOfRange", {
                first: text.gregorianDate(range.first),
                last: text.gregorianDate(range.last),
              })}
              copy={copyState}
              onCopy={onCopy}
              // Back to the calendar below, or in place of this screen if none is.
              onShowInCalendar={() =>
                conversion &&
                router.dismissTo({
                  pathname: BACK_DESTINATION.HIJRI_CALENDAR.href,
                  params: hijriDateParams(conversion.hijri),
                })
              }
              announce={changed}
            />

            {(offset !== HIJRI_NO_OFFSET || conversion) && (
              <SkyOccluder>
                <VStack gap="$tight">
                  {offset !== HIJRI_NO_OFFSET && (
                    <HijriNote icon={SlidersHorizontal}>
                      {t("hijriConverter.offsetLine", { value: hijriAdjustmentLabel(offset, t) })}
                    </HijriNote>
                  )}
                  {/* The caveat is about a converted date, so it waits for one. */}
                  {conversion && <SightingNote />}
                </VStack>
              </SkyOccluder>
            )}
          </VStack>
        </ScreenContent>
      </SkyScrollView>
    </ScreenSky>
  );
};

export default HijriConverterScreen;

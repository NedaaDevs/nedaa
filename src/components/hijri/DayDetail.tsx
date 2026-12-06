import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import Animated, {
  Easing,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";

import { FastTimes } from "@/components/hijri/FastTimes";
import { ObservanceGlyph } from "@/components/hijri/ObservanceGlyph";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import { MoonGlyph } from "@/components/ui/sky-background/MoonGlyph";
import { useElevationShadow } from "@/components/ui/material/edge";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { ELEVATION_LEVEL } from "@/constants/Elevation";
import { DETAIL_FADE_MS, FAST_TIMES_STATE } from "@/constants/HijriCalendar";
import { MOON_GLYPH_VARIANT } from "@/constants/MoonPhase";
import { SHEET_CURVE } from "@/constants/Motion";
import { OBSERVANCE_MARK } from "@/constants/ObservanceMarks";
import { useRTL } from "@/contexts/RTLContext";
import { useFastTimes } from "@/hooks/useFastTimes";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { MonthCell } from "@/utils/hijriMonthGrid";
import { isSightingDay, moonPhaseFor } from "@/utils/moonPhase";

const ROW_GLYPH_SIZE = 20;
const CURVE = Easing.bezier(...SHEET_CURVE);

type RowProps = { glyph: ReactNode; caption: string; name: string; line?: string };

/** A row under the dates: a mark, its kind, its name, a line on it. */
const DetailRow = ({ glyph, caption, name, line }: RowProps) => (
  <HStack
    gap="$stack"
    marginTop="$stack"
    paddingTop="$stack"
    borderTopWidth={1}
    borderColor="$track">
    <Box width="$6" paddingTop="$0.5">
      {glyph}
    </Box>
    <VStack flex={1}>
      <Text size="helper" fontWeight="600" color="$muted">
        {caption}
      </Text>
      <Text size="lg" fontWeight="600" color="$fg">
        {name}
      </Text>
      {line !== undefined && (
        <Text size="md" color="$fg" marginTop="$0.5">
          {line}
        </Text>
      )}
    </VStack>
  </HStack>
);

type Props = {
  cell: MonthCell;
  year: number;
  month: number;
  isToday: boolean;
  /** Says the detail as it changes; false keeps it silent, as on opening. */
  announce: boolean;
  /** Opens the converter on this day. */
  onConvert: () => void;
};

/** The selected day: dates, observances, a fast day's times, the moon. */
export const DayDetail = ({ cell, year, month, isToday, announce, onConvert }: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const text = useHijriCalendarText();
  const reduceMotion = useReducedMotion();
  const lift = useElevationShadow(ELEVATION_LEVEL.E1);
  const opacity = useSharedValue(1);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const fastTimes = useFastTimes(cell, month, isToday);
  const day = cell.gregorian.getTime();

  useEffect(() => {
    if (reduceMotion) return;
    opacity.set(0);
    opacity.set(withTiming(1, { duration: DETAIL_FADE_MS, easing: CURVE }));
  }, [day, reduceMotion, opacity]);

  const title = text.dayTitle(cell, month, text.yearAh(year));
  const phase = moonPhaseFor(cell.hijriDay);
  const phaseName = text.phaseName(cell.hijriDay);
  const sighting = isSightingDay(cell.hijriDay);
  const gregorian = text.gregorianDate(cell.gregorian);
  // Held while the times are read, so a pick is said once and whole.
  const settled = fastTimes?.state !== FAST_TIMES_STATE.READING;
  const spoken = text.sentences([
    text.dayTitle(cell, month, text.spokenYearAh(year)),
    gregorian,
    ...(isToday ? [t("hijriCalendar.today")] : []),
    ...(cell.observances.length
      ? cell.observances.map((o) => text.sentences([text.marked(o), t(o.rulingKey)]))
      : [t("hijriCalendar.nothingMarked")]),
    ...(fastTimes && settled ? [fastTimes.spoken] : []),
    phaseName,
    ...(sighting ? [t("hijriCalendar.moon.sighting"), text.sightingLine(month)] : []),
  ]);
  // A pick keeps what it said once settled, so a later change to Next or a
  // re-read is not said again.
  const [said, setSaid] = useState<{ day: number; message: string } | null>(null);
  const saying = announce && settled;
  if (saying && said?.day !== day) setSaid({ day, message: spoken });
  if (!announce && said !== null) setSaid(null);
  const message = saying && said?.day === day ? said.message : null;

  return (
    <Box>
      <SpokenStatus message={message} />
      <Animated.View style={fade}>
        <VStack
          padding="$cardPad"
          borderRadius="$card"
          backgroundColor="$raised"
          borderWidth={1}
          borderColor="$track"
          style={{ boxShadow: lift }}>
          <HStack alignItems="flex-start" gap="$stack">
            <VStack flex={1}>
              <Text size="2xl" bold typography="title" color="$fg">
                {title}
              </Text>
              <Text size="md" color="$muted">
                {gregorian}
              </Text>
            </VStack>
            {isToday && (
              <Box
                minHeight="$7"
                paddingHorizontal="$2.5"
                justifyContent="center"
                borderRadius="$chip"
                borderWidth={1.5}
                borderColor="$fg">
                <Text size="helper" fontWeight="600" color="$fg">
                  {t("hijriCalendar.today")}
                </Text>
              </Box>
            )}
          </HStack>
          {cell.observances.length === 0 ? (
            <Text size="label" color="$fg" marginTop="$inline">
              {t("hijriCalendar.nothingMarked")}
            </Text>
          ) : (
            cell.observances.map((observance) => (
              <DetailRow
                key={observance.id}
                glyph={
                  <ObservanceGlyph
                    observanceClass={observance.observanceClass}
                    size={ROW_GLYPH_SIZE}
                  />
                }
                caption={t(OBSERVANCE_MARK[observance.observanceClass].labelKey)}
                name={t(observance.nameKey)}
                line={t(observance.rulingKey)}
              />
            ))
          )}
          {fastTimes && <FastTimes day={fastTimes} />}
          <DetailRow
            glyph={
              <MoonGlyph variant={MOON_GLYPH_VARIANT.DISC} phase={phase} size={ROW_GLYPH_SIZE} />
            }
            caption={t("hijriCalendar.moon.title")}
            name={phaseName}
          />
          {sighting && (
            <DetailRow
              glyph={<MoonGlyph variant={MOON_GLYPH_VARIANT.SIGHTING} size={ROW_GLYPH_SIZE} />}
              caption={t("hijriCalendar.moon.thisEvening")}
              name={t("hijriCalendar.moon.sighting")}
              line={text.sightingLine(month)}
            />
          )}
          <Box marginTop="$stack">
            <TextAction
              label={t("hijriCalendar.convertThis")}
              hint={t("a11y.opens", { name: t(BACK_DESTINATION.HIJRI_CONVERTER.title) })}
              icon={isRTL ? ChevronLeft : ChevronRight}
              onPress={onConvert}
            />
          </Box>
        </VStack>
      </Animated.View>
    </Box>
  );
};

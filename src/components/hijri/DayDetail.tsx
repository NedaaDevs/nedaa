import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { Check, Copy } from "lucide-react-native";
import Animated, {
  Easing,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";

import { FastTimes } from "@/components/hijri/FastTimes";
import { ObservanceGlyph } from "@/components/hijri/ObservanceGlyph";
import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { Divider } from "@/components/ui/divider";
import { ErrorLine } from "@/components/ui/error-line";
import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pill, PILL_TONE } from "@/components/ui/pill";
import { MoonGlyph } from "@/components/ui/sky-background/MoonGlyph";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { DETAIL_FADE_MS, FAST_TIMES_STATE } from "@/constants/HijriCalendar";
import { COPY_STATE, type CopyState } from "@/constants/HijriConverter";
import { MOON_GLYPH_VARIANT } from "@/constants/MoonPhase";
import { SHEET_CURVE } from "@/constants/Motion";
import { OBSERVANCE_MARK } from "@/constants/ObservanceMarks";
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
  <VStack marginTop="$stack" gap="$stack">
    <Divider />
    <HStack gap="$stack">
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
  </VStack>
);

type Props = {
  cell: MonthCell;
  year: number;
  month: number;
  isToday: boolean;
  /** Says the detail as it changes; false keeps it silent, as on opening. */
  announce: boolean;
};

/** The selected day: dates, observances, a fast day's times, the moon. */
export const DayDetail = ({ cell, year, month, isToday, announce }: Props) => {
  const { t } = useTranslation();
  const text = useHijriCalendarText();
  const reduceMotion = useReducedMotion();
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

  // A copy belongs to the day it was made from; only the latest copy settles.
  const [copy, setCopy] = useState<{ day: number; state: CopyState } | null>(null);
  if (copy !== null && copy.day !== day) setCopy(null);
  const copyRequest = useRef(0);
  // A copy still pending when the day changes never settles.
  useEffect(() => {
    copyRequest.current += 1;
  }, [day]);
  const copyState = copy?.day === day ? copy.state : COPY_STATE.IDLE;
  const copied = copyState === COPY_STATE.COPIED;
  const onCopy = async () => {
    copyRequest.current += 1;
    const request = copyRequest.current;
    const settle = (state: CopyState) => {
      if (request === copyRequest.current) setCopy({ day, state });
    };
    try {
      const ok = await Clipboard.setStringAsync(`${title}\n${gregorian}`);
      settle(ok ? COPY_STATE.COPIED : COPY_STATE.FAILED);
    } catch {
      settle(COPY_STATE.FAILED);
    }
  };

  return (
    <Box>
      <SpokenStatus message={message} />
      <Animated.View style={fade}>
        <Card>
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
              <Pill tone={PILL_TONE.NEUTRAL} alignSelf="flex-start">
                {t("hijriCalendar.today")}
              </Pill>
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
              label={copied ? t("hijriConverter.copied") : t("hijriCalendar.copyDate")}
              icon={copied ? Check : Copy}
              onPress={() => void onCopy()}
            />
          </Box>
          {copyState === COPY_STATE.FAILED && (
            <Box marginTop="$stack">
              <ErrorLine message={t("hijriConverter.copyFailed")} announce />
            </Box>
          )}
          <SpokenStatus
            message={
              copied
                ? t("hijriConverter.a11y.copied", {
                    date: text.sentences([
                      text.dayTitle(cell, month, text.spokenYearAh(year)),
                      gregorian,
                    ]),
                  })
                : null
            }
          />
        </Card>
      </Animated.View>
    </Box>
  );
};

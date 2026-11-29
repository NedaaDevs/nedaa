import { useEffect, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Minus, Plus, TriangleAlert } from "lucide-react-native";

import { TodayBar } from "@/components/hijri/TodayBar";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { Grid } from "@/components/ui/grid";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { SpokenStatus } from "@/components/ui/live-region";
import { useElevationShadow } from "@/components/ui/material/edge";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { SIZE_MAP } from "@/components/ui/text/sizing";
import { VStack } from "@/components/ui/vstack";
import { ELEVATION_LEVEL } from "@/constants/Elevation";
import {
  HIJRI_MONTHS_PER_YEAR,
  HIJRI_YEAR_DIGITS,
  HIJRI_YEAR_MAX,
  HIJRI_YEAR_MIN,
} from "@/constants/Hijri";
import {
  HIJRI_CALENDAR_TEST_ID,
  JUMP_PANEL_MS,
  JUMP_PANEL_RISE,
  NAV_ICON_SIZE,
} from "@/constants/HijriCalendar";
import { SHEET_CURVE } from "@/constants/Motion";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { readHijriYear, type HijriYearMonth } from "@/utils/hijriMonthGrid";

const CURVE = Easing.bezier(...SHEET_CURVE);
const TABULAR = ["tabular-nums" as const];
const MONTHS = Array.from({ length: HIJRI_MONTHS_PER_YEAR }, (_, i) => i + 1);

type Props = {
  /** The month on screen. */
  shown: HijriYearMonth;
  /** Today's month, or null when today lies outside the table. */
  today: HijriYearMonth | null;
  onChoose: (month: HijriYearMonth) => void;
  onToday: () => void;
  onClose: () => void;
};

type MonthChoiceProps = {
  month: number;
  isShown: boolean;
  isToday: boolean;
  disabled: boolean;
  onPress: () => void;
};

const MonthChoice = ({ month, isShown, isToday, disabled, onPress }: MonthChoiceProps) => {
  const { t } = useTranslation();
  const text = useHijriCalendarText();
  const name = text.monthName(month);
  const ink = isShown ? "$bg" : "$fg";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      flexGrow={1}
      minHeight="$14"
      padding="$tight"
      paddingBottom="$inline"
      alignItems="center"
      justifyContent="center"
      borderRadius="$control"
      borderWidth={1}
      borderColor={isShown ? "$accent" : "$track"}
      backgroundColor={isShown ? "$accent" : "$surface"}
      accessibilityState={{ selected: isShown }}
      accessibilityLabel={
        isToday
          ? t("a11y.join", { first: name, second: t("a11y.hijriCalendar.jump.currentMonth") })
          : name
      }>
      <Text size="xs" fontWeight="500" color={isShown ? "$bg" : "$muted"} numeric>
        {text.digits(month)}
      </Text>
      <Text size="md" fontWeight="600" color={ink} textAlign="center">
        {name}
      </Text>
      {isToday && <TodayBar color={ink} />}
    </Pressable>
  );
};

type YearButtonProps = {
  icon: typeof Plus;
  label: string;
  disabled: boolean;
  onPress: () => void;
};

const YearButton = ({ icon, label, disabled, onPress }: YearButtonProps) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    height="$12"
    alignItems="center"
    justifyContent="center"
    borderRadius="$control"
    borderWidth={1}
    borderColor="$track"
    backgroundColor="$surface"
    accessibilityLabel={label}>
    <Icon as={icon} size={NAV_ICON_SIZE} color="$fg" />
  </Pressable>
);

/** Jumps to any month of the table: a year by steps or typed, then its month. */
export const HijriJumpPanel = ({ shown, today, onChoose, onToday, onClose }: Props) => {
  const { t } = useTranslation();
  const text = useHijriCalendarText();
  const reduceMotion = useReducedMotion();
  const lift = useElevationShadow(ELEVATION_LEVEL.E1);

  // `year`: the last typed or stepped year in the table; `typed`: the field.
  const [year, setYear] = useState(shown.year);
  const [typed, setTyped] = useState(() => text.digits(shown.year));
  const [outOfRange, setOutOfRange] = useState(false);
  // A month shown from outside (arrows, midnight) resets the year to it.
  const [seen, setSeen] = useState(shown);
  if (seen.year !== shown.year || seen.month !== shown.month) {
    setSeen(shown);
    setYear(shown.year);
    setTyped(text.digits(shown.year));
    setOutOfRange(false);
  }
  useEffect(() => Keyboard.dismiss(), [seen]);
  const error = outOfRange
    ? t("hijriCalendar.jump.yearError", {
        from: text.digits(HIJRI_YEAR_MIN),
        to: text.digits(HIJRI_YEAR_MAX),
      })
    : null;

  const rise = useSharedValue(0);
  const fade = useSharedValue(1);
  const entrance = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ translateY: rise.get() }],
  }));
  // Before paint, so the panel never shows at rest before it rises.
  useLayoutEffect(() => {
    if (reduceMotion) return;
    rise.set(JUMP_PANEL_RISE);
    rise.set(withTiming(0, { duration: JUMP_PANEL_MS, easing: CURVE }));
    fade.set(0);
    fade.set(withTiming(1, { duration: JUMP_PANEL_MS, easing: CURVE }));
  }, [reduceMotion, rise, fade]);

  // A whole year is judged as it is typed; a shorter one when typing ends.
  const type = (next: string) => {
    setTyped(next);
    const read = readHijriYear(next);
    if (read !== null) setYear(read);
    setOutOfRange(read === null && next.length >= HIJRI_YEAR_DIGITS);
  };
  // A blur after a step or a reset carries the text from before it.
  const settle = (final: string) => {
    if (final !== typed) return;
    if (readHijriYear(final) === null) setOutOfRange(true);
    else setTyped(text.digits(year));
  };
  // Taps reach the panel with the keyboard up, so a press settles the field
  // first: false keeps the panel where it is, with the error.
  const settled = () => {
    if (!outOfRange && readHijriYear(typed) === null) {
      setOutOfRange(true);
      return false;
    }
    Keyboard.dismiss();
    return true;
  };

  // After an error, a step starts from the last year in the table.
  const step = (delta: 1 | -1) => {
    if (!settled()) return;
    const next = year + delta;
    setYear(next);
    setTyped(text.digits(next));
    setOutOfRange(false);
  };
  const choose = (month: number) => {
    if (settled()) onChoose({ year, month });
  };

  return (
    <Animated.View style={entrance}>
      <VStack
        marginTop="$stack"
        padding="$group"
        borderRadius="$card"
        backgroundColor="$raised"
        borderWidth={1}
        borderColor="$track"
        style={{ boxShadow: lift }}
        role="group"
        accessibilityLabel={t("a11y.hijriCalendar.jump.panel")}>
        <HStack alignItems="flex-end" gap="$inline">
          <YearButton
            icon={Minus}
            label={t("a11y.hijriCalendar.jump.previousYear")}
            disabled={year <= HIJRI_YEAR_MIN}
            onPress={() => step(-1)}
          />
          <VStack flex={1} gap="$tight">
            {/* The field carries this name, so the reader skips the caption. */}
            <Text
              size="helper"
              fontWeight="600"
              color="$muted"
              textAlign="center"
              accessibilityElementsHidden
              importantForAccessibility="no">
              {t("hijriCalendar.jump.year")}
            </Text>
            <Input
              size="lg"
              value={typed}
              onChangeText={type}
              onEndEditing={({ nativeEvent }) => settle(nativeEvent.text)}
              keyboardType="number-pad"
              returnKeyType="done"
              maxLength={HIJRI_YEAR_DIGITS}
              selectTextOnFocus
              autoCorrect={false}
              textAlign="center"
              fontSize={SIZE_MAP.headline}
              fontWeight="600"
              fontVariant={TABULAR}
              backgroundColor="$bg"
              borderWidth={outOfRange ? 2 : 1.5}
              borderColor={outOfRange ? "$warn" : "$muted"}
              focusStyle={{ borderColor: outOfRange ? "$warn" : "$accent" }}
              accessibilityLabel={t("hijriCalendar.jump.year")}
              accessibilityHint={error ?? undefined}
            />
          </VStack>
          <YearButton
            icon={Plus}
            label={t("a11y.hijriCalendar.jump.nextYear")}
            disabled={year >= HIJRI_YEAR_MAX}
            onPress={() => step(1)}
          />
        </HStack>

        <SpokenStatus message={error} />
        {error && (
          <HStack marginTop="$inline" gap="$1.5" alignItems="flex-start">
            <Box marginTop={1} testID={HIJRI_CALENDAR_TEST_ID.JUMP_ERROR_ICON}>
              <Icon as={TriangleAlert} size="md" color="$warn" />
            </Box>
            <Text size="md" fontWeight="500" color="$fg" flex={1}>
              {error}
            </Text>
          </HStack>
        )}

        <Box marginTop="$group">
          <Grid columns={3} gap="$inline">
            {MONTHS.map((month) => (
              <Grid.Item key={month}>
                <MonthChoice
                  month={month}
                  isShown={year === shown.year && month === shown.month}
                  isToday={today !== null && year === today.year && month === today.month}
                  disabled={outOfRange}
                  onPress={() => choose(month)}
                />
              </Grid.Item>
            ))}
          </Grid>
        </Box>

        <HStack marginTop="$stack" justifyContent="space-between" gap="$inline">
          {today && (
            <Button
              variant="link"
              onPress={onToday}
              accessibilityLabel={t("hijriCalendar.jump.backToToday")}>
              <Button.Text>{t("hijriCalendar.jump.backToToday")}</Button.Text>
            </Button>
          )}
          <Button
            action="default"
            variant="link"
            marginStart="auto"
            onPress={onClose}
            accessibilityLabel={t("common.close")}>
            <Button.Text>{t("common.close")}</Button.Text>
          </Button>
        </HStack>
      </VStack>
    </Animated.View>
  );
};

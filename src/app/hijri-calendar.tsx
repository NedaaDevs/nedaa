import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useNavigation } from "expo-router";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  CalendarCheck,
  CalendarSearch,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Info,
} from "lucide-react-native";

import { ComingOccasions, OCCASIONS_SURFACE } from "@/components/hijri/ComingOccasions";
import { DayDetail } from "@/components/hijri/DayDetail";
import { HijriAdjustmentEntry } from "@/components/hijri/HijriAdjustmentEntry";
import { HijriJumpPanel } from "@/components/hijri/HijriJumpPanel";
import { SightingNote } from "@/components/hijri/HijriNote";
import { HijriMonthGrid } from "@/components/hijri/HijriMonthGrid";
import { ObservanceGlyph } from "@/components/hijri/ObservanceGlyph";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { ScreenContent, screenGutterWidth } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { MoonGlyph } from "@/components/ui/sky-background/MoonGlyph";
import { isCursiveLocale, Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { HIJRI_YEAR_MAX, HIJRI_YEAR_MIN } from "@/constants/Hijri";
import {
  EXPANDED_COLUMN_FLEX,
  EXPANDED_DAY_MAX_WIDTH,
  EXPANDED_MONTH_WIDTH,
  HIJRI_CALENDAR_PARAM,
  HIJRI_CALENDAR_SECTION,
  HIJRI_CALENDAR_TEST_ID,
  JUMP_CALENDAR,
  MONTH_CHANGE_MS,
  MONTH_SLIDE,
  NAV_ICON_SIZE,
  type JumpCalendar,
} from "@/constants/HijriCalendar";
import { HIJRI_DATE_PARAM } from "@/constants/HijriConverter";
import { MOON_GLYPH_VARIANT } from "@/constants/MoonPhase";
import { SHEET_CURVE } from "@/constants/Motion";
import { MARK_ORDER, OBSERVANCE_MARK } from "@/constants/ObservanceMarks";
import { MONTH_NOTES } from "@/constants/Observances";
import { useRTL } from "@/contexts/RTLContext";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import { useHaptic } from "@/hooks/useHaptic";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useStatusBarFade } from "@/hooks/useStatusBarFade";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { focusOn } from "@/utils/accessibilityFocus";
import { HijriNative, type HijriDate } from "@/utils/date";
import { hijriDateAtPlace } from "@/utils/hijriDay";
import { readHijriDateParams } from "@/utils/hijriConverter";
import {
  buildMonthGrid,
  clampHijriMonth,
  hijriMonthIndex,
  stepMonth,
  type HijriYearMonth,
  type MonthCell,
} from "@/utils/hijriMonthGrid";
import { cellMarks } from "@/utils/observances";

/** `quiet` is a day the route opened on, which the detail does not announce. */
type PickedDay = HijriYearMonth & { day: number; quiet?: boolean };

const CURVE = Easing.bezier(...SHEET_CURVE);
const LEGEND_GLYPH_SIZE = 16;
type DateParams = Record<(typeof HIJRI_DATE_PARAM)[keyof typeof HIJRI_DATE_PARAM], undefined>;
const CLEARED_DATE: DateParams = {
  [HIJRI_DATE_PARAM.YEAR]: undefined,
  [HIJRI_DATE_PARAM.MONTH]: undefined,
  [HIJRI_DATE_PARAM.DAY]: undefined,
};
const CLEARED_SECTION = { [HIJRI_CALENDAR_PARAM.SECTION]: undefined };

/** One legend mark beside its name. */
const LegendEntry = ({ label, children }: { label: string; children: ReactNode }) => (
  <HStack alignItems="center" gap="$1.5" minHeight="$6">
    {children}
    <Text size="helper" color="$fg">
      {label}
    </Text>
  </HStack>
);

const sameMonth = (a: HijriYearMonth, b: HijriYearMonth) =>
  a.year === b.year && a.month === b.month;

/** The space between the month and the day's column. */
const PAIR_GAP = "$section";

/**
 * One Hijri month at a time, its marks, and the selected day. On an expanded
 * screen the month takes the start column and the day the end column, so a tap
 * changes the day without moving the month.
 */
const HijriCalendarScreen = () => {
  const { t, i18n } = useTranslation();
  // Sets this screen's own params, by its route, even before it has focus.
  const navigation = useNavigation<{
    setParams: (params: DateParams | typeof CLEARED_SECTION) => void;
  }>();
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const text = useHijriCalendarText();
  const reduceMotion = useReducedMotion();
  const expanded = useDeviceClass() === DEVICE_CLASS.EXPANDED;
  // Both columns at their widest, with the gap and the gutters. Capping here alone holds the
  // day to its maximum and centres the pair; a second cap on the day collapses it in Yoga.
  const pairMaxWidth =
    EXPANDED_MONTH_WIDTH.MAX +
    getTokenValue(PAIR_GAP, "space") +
    EXPANDED_DAY_MAX_WIDTH +
    2 * screenGutterWidth();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const offset = useAppStore((s) => s.hijriDaysOffset);
  const weekStartsOn = usePreferencesStore((s) => s.weekStartsOn);
  const timezone = useLocationStore((s) => s.locationDetails.timezone);
  const now = useTodayClock();
  const params = useLocalSearchParams();
  const carried = readHijriDateParams(params);
  const section = params[HIJRI_CALENDAR_PARAM.SECTION];
  const toConverter = section === HIJRI_CALENDAR_SECTION.CONVERTER;

  const todayAt = (days: number) => hijriDateAtPlace(now, timezone, days);
  const today = todayAt(offset);

  // Null follows today's month, so midnight at a month's end moves the view.
  const [chosen, setChosen] = useState<HijriYearMonth | null>(null);
  const [picked, setPicked] = useState<PickedDay | null>(null);
  // The calendar the open jump panel moves by, or null while it is closed.
  const [jump, setJump] = useState<JumpCalendar | null>(() =>
    toConverter ? JUMP_CALENDAR.GREGORIAN : null
  );
  // The converter's section opens the date panel, also on a calendar already
  // open. The param is then cleared, so the same route opens it again.
  const [seenSection, setSeenSection] = useState(section);
  if (section !== seenSection) {
    setSeenSection(section);
    if (toConverter) setJump(JUMP_CALENDAR.GREGORIAN);
  }
  const jumping = jump !== null;
  const title = useRef<ViewInstance>(null);
  // Set when the panel closes from inside, so reader focus goes back to the title.
  const refocus = useRef(false);
  const scroller = useRef<ScrollViewInstance>(null);
  // The content's top in the scroll view, and the occasions' top in the content.
  const contentY = useRef<number | null>(null);
  const dayColumnY = useRef<number | null>(null);
  const occasionsY = useRef<number | null>(null);
  // Set when the route opens on the occasions. A touch, a drag, or a change of
  // month or day clears it, so the page then stays where the reader put it.
  const toOccasions = useRef(
    params[HIJRI_CALENDAR_PARAM.SECTION] === HIJRI_CALENDAR_SECTION.OCCASIONS
  );
  // Where the status-bar fade ends; 0 on a screen padded below the bar.
  const statusBarFade = useStatusBarFade();
  const fadeEnd = statusBarFade ? statusBarFade.hidden + statusBarFade.ramp : 0;
  // A clock outside the table opens on its nearest end.
  const home = clampHijriMonth(today);

  // An adjustment keeps the month shown and the picked day's Gregorian date.
  // It runs first, so a date carried in the same render is set on top of it.
  const [seenOffset, setSeenOffset] = useState(offset);
  if (offset !== seenOffset) {
    const before = chosen ?? clampHijriMonth(todayAt(seenOffset));
    const moved = picked && HijriNative.addDays(picked, offset - seenOffset);
    // A picked day in view stays in view, so the view follows it to its new month.
    const kept = moved && sameMonth(picked, before) ? clampHijriMonth(moved) : before;
    setSeenOffset(offset);
    setChosen(sameMonth(kept, home) ? null : kept);
    if (moved) setPicked({ year: moved.year, month: moved.month, day: moved.day, quiet: true });
  }
  // A date in the route opens its month with it picked. The params are then
  // cleared, so the same date carried back later opens again.
  const carriedKey = carried && `${carried.year}-${carried.month}-${carried.day}`;
  const [applied, setApplied] = useState<string | null>(null);
  if (!carried && applied !== null) setApplied(null);
  if (carried && carriedKey !== applied) {
    const month = clampHijriMonth(carried);
    setApplied(carriedKey);
    setChosen(sameMonth(month, home) ? null : month);
    setPicked({ ...month, day: carried.day, quiet: true });
    // The panel hides the grid, so it closes to show the carried month.
    setJump(null);
  }
  const shown = chosen ?? home;
  const isTodayMonth = sameMonth(today, shown);
  const pickedHere = picked !== null && sameMonth(picked, shown);
  const selectedDay = pickedHere ? picked.day : isTodayMonth ? today.day : null;

  const grid = buildMonthGrid({ ...shown, hijriDaysOffset: offset, weekStartsOn });
  const selected = selectedDay === null ? null : grid.cells[selectedDay - 1];
  // The Gregorian side opens on the selected day, or the month's first.
  const opensOn = (selected ?? grid.cells[0]).gregorian;
  const gregorianStart = {
    year: opensOn.getFullYear(),
    month: opensOn.getMonth() + 1,
    day: opensOn.getDate(),
  };
  const previous = stepMonth(shown.year, shown.month, -1);
  const next = stepMonth(shown.year, shown.month, 1);
  const note = MONTH_NOTES[shown.month];

  // The legend names only the marks the month's cells draw.
  const legend = MARK_ORDER.filter((observanceClass) =>
    grid.cells.some((cell) => cellMarks(cell.observances).includes(observanceClass))
  );

  const firstDate = grid.cells[0].gregorian;
  const lastDate = grid.cells[grid.cells.length - 1].gregorian;
  const oneMonth = firstDate.getMonth() === lastDate.getMonth();
  const spanEnds = {
    from: text.dated(
      firstDate,
      firstDate.getFullYear() === lastDate.getFullYear() ? "MMMM" : "MMMM yyyy"
    ),
    to: text.dated(lastDate, "MMMM yyyy"),
  };
  const span = oneMonth
    ? text.dated(firstDate, "MMMM yyyy")
    : t("hijriCalendar.monthSpan", spanEnds);
  const spokenSpan = oneMonth ? span : t("a11y.hijriCalendar.monthSpan", spanEnds);

  const shift = useSharedValue(0);
  const fade = useSharedValue(1);
  const slide = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ translateX: shift.get() }],
  }));

  // Set by a page turn; a month change from the clock or the offset stays still.
  const direction = useRef(0);
  const shownIndex = hijriMonthIndex(shown);
  // Before paint, so the new month never shows at rest before it slides.
  useLayoutEffect(() => {
    const sign = direction.current;
    direction.current = 0;
    if (sign === 0 || reduceMotion) return;
    // The new month enters from the side it lies on, mirrored under RTL.
    shift.set(sign * MONTH_SLIDE * (isRTL ? -1 : 1));
    shift.set(withTiming(0, { duration: MONTH_CHANGE_MS, easing: CURVE }));
    fade.set(0);
    fade.set(withTiming(1, { duration: MONTH_CHANGE_MS, easing: CURVE }));
  }, [shownIndex, reduceMotion, isRTL, shift, fade]);

  const release = () => {
    toOccasions.current = false;
  };

  // Not awaited: the month is stored against the `home` of this render.
  const show = (destination: HijriYearMonth) => {
    release();
    void selectionHaptic();
    direction.current = Math.sign(hijriMonthIndex(destination) - shownIndex);
    setChosen(sameMonth(destination, home) ? null : destination);
    setPicked(null);
  };

  /** Lands the occasions just below the fade, again as the day above grows. */
  const settleOnOccasions = () => {
    if (
      !toOccasions.current ||
      contentY.current === null ||
      dayColumnY.current === null ||
      occasionsY.current === null
    )
      return;
    scroller.current?.scrollTo({
      y: Math.max(0, contentY.current + dayColumnY.current + occasionsY.current - fadeEnd),
      animated: false,
    });
  };

  /** Opens an occasion's month with its day picked, from the top. */
  const openOccasion = (date: HijriDate) => {
    show(date);
    setPicked(date);
    setJump(null);
    scroller.current?.scrollTo({ y: 0, animated: !reduceMotion });
  };

  useEffect(() => {
    if (applied !== null) navigation.setParams(CLEARED_DATE);
  }, [applied, navigation]);

  useEffect(() => {
    if (toConverter) navigation.setParams(CLEARED_SECTION);
  }, [toConverter, navigation]);

  useEffect(() => {
    if (jumping || !refocus.current) return;
    refocus.current = false;
    focusOn(title.current);
  }, [jumping]);
  const closeJump = () => {
    refocus.current = true;
    setJump(null);
  };

  const PreviousIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;
  /** The line at either end of the table, with the year said by `year`. */
  const edgeLine = (year: (value: number) => string) =>
    !previous
      ? t("hijriCalendar.rangeStart", { year: year(HIJRI_YEAR_MIN) })
      : !next
        ? t("hijriCalendar.rangeEnd", { year: year(HIJRI_YEAR_MAX) })
        : null;
  const edge = edgeLine(text.yearAh);

  const noteCard = note && (
    <Card paddingVertical="$stack">
      <Text size="sm" fontWeight="600" color="$muted">
        {t("hijriCalendar.thisMonth")}
      </Text>
      <Text size="label" color="$fg">
        {t(note)}
      </Text>
    </Card>
  );

  const detail = selected && (
    <VStack>
      <DayDetail
        cell={selected}
        year={shown.year}
        month={shown.month}
        isToday={isTodayMonth && selected.hijriDay === today.day}
        announce={pickedHere && !picked.quiet}
      />
    </VStack>
  );

  // Its top is measured in the day's column, which sits under the month on a phone
  // and at the row's top on expanded; the scroll adds both offsets.
  const occasions = (
    <VStack
      testID={HIJRI_CALENDAR_TEST_ID.OCCASIONS}
      onLayout={({ nativeEvent }) => {
        occasionsY.current = nativeEvent.layout.y;
        settleOnOccasions();
      }}>
      <ComingOccasions surface={OCCASIONS_SURFACE.CALENDAR} onOpen={openOccasion} />
    </VStack>
  );

  const monthBlock = (
    <SkyOccluder>
      <HStack alignItems="center" gap="$tight">
        <Pressable
          onPress={() => previous && show(previous)}
          disabled={!previous}
          alignItems="center"
          justifyContent="center"
          borderRadius="$control"
          accessibilityLabel={t("a11y.hijriCalendar.previousMonth")}>
          <Icon as={PreviousIcon} size={NAV_ICON_SIZE} color="$accent" />
        </Pressable>
        <Pressable
          ref={title}
          flex={1}
          alignItems="center"
          justifyContent="center"
          minHeight="$16"
          paddingVertical="$tight"
          paddingHorizontal="$inline"
          borderRadius="$control"
          backgroundColor={jumping ? "$pressed" : "transparent"}
          onPress={() => {
            release();
            setJump((open) => (open ? null : JUMP_CALENDAR.HIJRI));
          }}
          accessibilityState={{ expanded: jumping }}
          accessibilityLabel={t("a11y.hijriCalendar.jump.open", {
            month: text.monthName(shown.month),
            year: text.spokenYearAh(shown.year),
            span: spokenSpan,
          })}>
          <HStack alignItems="center" gap="$1.5" maxWidth="100%">
            <Text
              size={isCursiveLocale(i18n.language) ? "heading" : "3xl"}
              bold
              typography="title"
              color="$fg"
              flexShrink={1}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {text.monthName(shown.month)}
            </Text>
            <Icon as={jumping ? ChevronUp : ChevronDown} size="md" color="$muted" />
          </HStack>
          <Text size="md" fontWeight="500" color="$muted" textAlign="center">
            {t("hijriCalendar.monthCaption", { year: text.yearAh(shown.year), span })}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => next && show(next)}
          disabled={!next}
          alignItems="center"
          justifyContent="center"
          borderRadius="$control"
          accessibilityLabel={t("a11y.hijriCalendar.nextMonth")}>
          <Icon as={NextIcon} size={NAV_ICON_SIZE} color="$accent" />
        </Pressable>
      </HStack>

      {edge && (
        <Card
          variant="filled"
          marginTop="$inline"
          paddingVertical="$2.5"
          paddingHorizontal="$stack">
          <HStack gap="$inline">
            <Box marginTop={1}>
              <Icon as={Info} size="md" color="$muted" />
            </Box>
            <Text
              size="md"
              color="$fg"
              flex={1}
              accessibilityLabel={edgeLine(text.spokenYearAh) ?? undefined}>
              {edge}
            </Text>
          </HStack>
        </Card>
      )}

      {jumping ? (
        <HijriJumpPanel
          calendar={jump}
          onCalendar={setJump}
          shown={shown}
          today={sameMonth(today, home) ? today : null}
          gregorian={gregorianStart}
          shownDay={selectedDay === null ? null : { ...shown, day: selectedDay }}
          offset={offset}
          onChoose={(month) => {
            show(clampHijriMonth(month));
            closeJump();
          }}
          onShowDay={(day) => {
            show(day);
            setPicked(day);
            closeJump();
          }}
          onToday={() => {
            show(home);
            closeJump();
          }}
          onClose={closeJump}
        />
      ) : (
        <>
          <Animated.View style={slide}>
            <HijriMonthGrid
              grid={grid}
              todayDay={isTodayMonth ? today.day : null}
              selectedDay={selectedDay}
              onSelect={(cell: MonthCell) => {
                release();
                setPicked({ ...shown, day: cell.hijriDay });
              }}
            />
          </Animated.View>

          <HStack
            testID={HIJRI_CALENDAR_TEST_ID.LEGEND}
            flexWrap="wrap"
            rowGap="$tight"
            columnGap="$group"
            marginTop="$stack">
            {legend.map((observanceClass) => (
              <LegendEntry
                key={observanceClass}
                label={t(OBSERVANCE_MARK[observanceClass].labelKey)}>
                <ObservanceGlyph observanceClass={observanceClass} size={LEGEND_GLYPH_SIZE} />
              </LegendEntry>
            ))}
            {/* Every month has a 29th, so its sighting mark is always drawn. */}
            <LegendEntry label={t("hijriCalendar.moon.sighting")}>
              <MoonGlyph variant={MOON_GLYPH_VARIANT.SIGHTING} size={LEGEND_GLYPH_SIZE} />
            </LegendEntry>
          </HStack>
        </>
      )}

      <Box marginTop="$stack">
        <SightingNote />
      </Box>
      <HijriAdjustmentEntry />
    </SkyOccluder>
  );

  // Keyed, so swapping their order on a fold moves them rather than remounting them.
  const dayDetail = <Fragment key="detail">{detail}</Fragment>;
  const monthNote = <Fragment key="note">{noteCard}</Fragment>;

  return (
    <ScreenSky>
      <SkyScrollView
        ref={scroller}
        testID={HIJRI_CALENDAR_TEST_ID.SCROLL}
        onScrollBeginDrag={release}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <SkyOccluder>
          <ScreenHeader
            column={!expanded}
            title={t("hijriCalendar.title")}
            back={{ fallback: BACK_DESTINATION.TOOLS }}
            actions={[
              {
                icon: CalendarSearch,
                label: t("a11y.hijriCalendar.convert"),
                hint: t("a11y.hijriCalendar.convertHint"),
                onPress: () => {
                  release();
                  setJump(JUMP_CALENDAR.GREGORIAN);
                },
              },
              ...(isTodayMonth || !sameMonth(today, home)
                ? []
                : [
                    {
                      icon: CalendarCheck,
                      label: t("a11y.hijriCalendar.today"),
                      hint: t("a11y.hijriCalendar.todayHint"),
                      onPress: () => {
                        if (jumping) closeJump();
                        show(home);
                      },
                    },
                  ]),
            ]}
          />
        </SkyOccluder>

        <ScreenContent
          testID={HIJRI_CALENDAR_TEST_ID.CONTENT}
          fullWidth={expanded}
          {...(expanded
            ? ({ width: "100%", maxWidth: pairMaxWidth, alignSelf: "center" } as const)
            : undefined)}
          paddingBottom="$section"
          gap="$group"
          onTouchStart={release}
          onLayout={({ nativeEvent }) => {
            contentY.current = nativeEvent.layout.y;
            settleOnOccasions();
          }}>
          {/*
            One tree for both classes, so a fold changes only styles: the month stacks
            over the day on a phone and sits at the start of a row on expanded. The
            day's column puts the picked day first on expanded, beside the month, and
            the month note first on a phone, right under the month it describes.
          */}
          <VStack
            flexDirection={expanded ? "row" : "column"}
            gap={expanded ? PAIR_GAP : "$group"}
            alignItems={expanded ? "flex-start" : "stretch"}>
            <VStack
              testID={HIJRI_CALENDAR_TEST_ID.MONTH_COLUMN}
              flex={expanded ? EXPANDED_COLUMN_FLEX.MONTH : undefined}
              minWidth={expanded ? EXPANDED_MONTH_WIDTH.MIN : undefined}
              maxWidth={expanded ? EXPANDED_MONTH_WIDTH.MAX : undefined}>
              {monthBlock}
            </VStack>
            {/* The wrapper is the content's only child, at its top, so this y is the content's too. */}
            <VStack
              testID={HIJRI_CALENDAR_TEST_ID.DAY_COLUMN}
              flex={expanded ? EXPANDED_COLUMN_FLEX.DAY : undefined}
              minWidth={0}
              gap="$group"
              onLayout={({ nativeEvent }) => {
                dayColumnY.current = nativeEvent.layout.y;
                settleOnOccasions();
              }}>
              {expanded ? [dayDetail, monthNote] : [monthNote, dayDetail]}
              {occasions}
            </VStack>
          </VStack>
        </ScreenContent>
      </SkyScrollView>
    </ScreenSky>
  );
};

export default HijriCalendarScreen;

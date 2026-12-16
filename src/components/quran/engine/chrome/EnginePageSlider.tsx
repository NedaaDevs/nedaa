import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { Material, MATERIAL } from "@/components/ui/material";
import { sizeValue } from "@/components/ui/media";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { TOTAL_PAGES } from "@/constants/Quran";
import { useHaptic } from "@/hooks/useHaptic";
import { getEnginePageIndex, surahForPage } from "@/services/quran-engine/engineAtlas";
import { juzForPage, juzLabel } from "@/utils/juz";
import { formatNumberToLocale } from "@/utils/number";
import {
  isFineDrag,
  juzStep,
  landedPage,
  pageX,
  scrubbedPage,
  stepPage,
  surahStep,
} from "@/utils/pageScrub";
import { pagesOfSpread, spreadOf } from "@/utils/readerSpread";
import { localizedSurahName, metadataFontFamily } from "@/utils/surahName";

export const ENGINE_SLIDER = {
  TRACK: "engine-slider-track",
  PAN: "engine-slider-pan",
  THUMB: "engine-slider-thumb",
  READOUT: "engine-slider-readout",
} as const;

/**
 * The slider's sizes from the token scale: the touch band, the thumb at rest
 * (the track's ends hold its centre) and the thumb held.
 */
export const engineSliderSize = () => ({
  touch: sizeValue("$target"),
  handle: sizeValue("$4"),
  held: sizeValue("$6"),
});

/** The screen reader's named steps, past the page-by-page adjust. */
export const ENGINE_SLIDER_ACTION = {
  NEXT_SURAH: "nextSurah",
  PREVIOUS_SURAH: "previousSurah",
  NEXT_JUZ: "nextJuz",
  PREVIOUS_JUZ: "previousJuz",
} as const;

/** The screen reader's page-by-page adjust actions. */
export const ENGINE_SLIDER_ADJUST = {
  INCREMENT: "increment",
  DECREMENT: "decrement",
} as const;
export type EngineSliderAdjust = (typeof ENGINE_SLIDER_ADJUST)[keyof typeof ENGINE_SLIDER_ADJUST];

// The readout's least width; larger text widens it up to the track's width.
const READOUT_MIN = 176;
const GLIDE_MS = 150;

// Next page is "increment", as the Mushaf reads: page 1 at the right end.
const ADJUST_STEP: Record<EngineSliderAdjust, number> = {
  [ENGINE_SLIDER_ADJUST.INCREMENT]: 1,
  [ENGINE_SLIDER_ADJUST.DECREMENT]: -1,
};
const isAdjust = (name: string): name is EngineSliderAdjust => Object.hasOwn(ADJUST_STEP, name);

const pagesLabel = (page: number, spread: boolean): string => {
  const pages = spread ? pagesOfSpread(spreadOf(page)) : [page];
  return pages.map((p) => formatNumberToLocale(String(p))).join("–");
};

type EnginePageSliderProps = {
  /** The page in hand: an engine page, or a stored one in the text view. */
  page: number;
  /** Two pages show side by side; the slider lands on a spread's first page. */
  spread: boolean;
  /** Turns to a page, counted as `page` is. */
  onTurn: (page: number) => void;
  /** True from the finger landing on the track to the drag ending. */
  onSlidingChange: (sliding: boolean) => void;
};

// The engine reader's page slider: a drag moves on from the thumb and turns on
// lift; a finger risen above the track moves it at a quarter of the speed.
const EnginePageSlider = ({ page, spread, onTurn, onSlidingChange }: EnginePageSliderProps) => {
  const { t } = useTranslation();
  const accent = useThemeColor("$accent");
  const pageTick = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  const juzTick = useHaptic(HAPTIC_FEEDBACK.MEDIUM);

  const size = engineSliderSize();
  const [width, setWidth] = useState(0);
  const span = Math.max(0, width - size.handle);
  const [held, setHeld] = useState<{ page: number; fine: boolean } | null>(null);

  const thumb = useSharedValue(page);
  const anchorPage = useSharedValue(page);
  const anchorX = useSharedValue(0);
  const startY = useSharedValue(0);
  const fine = useSharedValue(false);
  const holding = useSharedValue(false);
  const readoutWidth = useSharedValue(READOUT_MIN);
  // The page the last tick was for, so each page or juz ticks once.
  const ticked = useSharedValue(page);
  // The whole page last sent to the JS thread, so a drag sends once per page.
  const sent = useSharedValue(page);

  // The thumb follows the page in hand between drags.
  useEffect(() => {
    if (!holding.get()) thumb.set(withTiming(page, { duration: GLIDE_MS }));
  }, [page, holding, thumb]);

  const scrub = (at: number, fineNow: boolean) => {
    const landed = landedPage(at, spread);
    setHeld((h) =>
      h?.page === landed && h.fine === fineNow ? h : { page: landed, fine: fineNow }
    );
    if (landed === ticked.get()) return;
    const crossedJuz = juzForPage(landed) !== juzForPage(ticked.get());
    ticked.set(landed);
    if (crossedJuz) juzTick();
    else if (fineNow) pageTick();
  };
  // A drag turns only when it ends on its own; a cancel puts the thumb back.
  const settle = (at: number, success: boolean) => {
    const landed = landedPage(at, spread);
    ticked.set(landed);
    if (success && landed !== landedPage(page, spread)) onTurn(landed);
    else thumb.set(withTiming(page, { duration: GLIDE_MS }));
  };
  // A drag starts from where the thumb is, so its first tick is a real move.
  const begin = (at: number) => {
    ticked.set(landedPage(at, spread));
    setHeld({ page: landedPage(at, spread), fine: false });
  };

  const pan = Gesture.Pan()
    .minDistance(0)
    .withTestId(ENGINE_SLIDER.PAN)
    .onBegin(() => {
      "worklet";
      holding.set(true);
      scheduleOnRN(onSlidingChange, true);
    })
    .onStart((e) => {
      "worklet";
      anchorPage.set(thumb.get());
      anchorX.set(e.x);
      startY.set(e.y);
      fine.set(false);
      sent.set(Math.round(thumb.get()));
      scheduleOnRN(begin, thumb.get());
    })
    .onUpdate((e) => {
      "worklet";
      const fineNow = isFineDrag(startY.get(), e.y);
      const turnedFine = fineNow !== fine.get();
      // A change of speed starts the next stretch where the thumb is.
      if (turnedFine) {
        fine.set(fineNow);
        anchorPage.set(thumb.get());
        anchorX.set(e.x);
      }
      const at = scrubbedPage(anchorPage.get(), anchorX.get(), e.x, span, fineNow);
      thumb.set(at);
      if (!turnedFine && Math.round(at) === sent.get()) return;
      sent.set(Math.round(at));
      scheduleOnRN(scrub, at, fineNow);
    })
    .onEnd((_e, success) => {
      "worklet";
      scheduleOnRN(settle, thumb.get(), success);
    })
    .onFinalize(() => {
      "worklet";
      holding.set(false);
      scheduleOnRN(setHeld, null);
      scheduleOnRN(onSlidingChange, false);
    });

  // The thumb keeps one size and grows by scale while a finger holds it.
  const handleStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: pageX(thumb.get(), span) + (size.handle - size.held) / 2 },
      { scale: holding.get() ? 1 : size.handle / size.held },
    ],
  }));
  // The filled part runs from page 1 at the right end to the thumb.
  const fillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, span - pageX(thumb.get(), span)),
  }));
  // The readout centres on the thumb but stays inside the track.
  const readoutStyle = useAnimatedStyle(() => {
    const centred = pageX(thumb.get(), span) + size.handle / 2 - readoutWidth.get() / 2;
    const max = Math.max(0, width - readoutWidth.get());
    return { transform: [{ translateX: Math.min(Math.max(centred, 0), max) }] };
  });

  const index = getEnginePageIndex();
  const named: Record<string, () => number | null> = {
    [ENGINE_SLIDER_ACTION.NEXT_SURAH]: () => (index ? surahStep(index, page, 1) : null),
    [ENGINE_SLIDER_ACTION.PREVIOUS_SURAH]: () => (index ? surahStep(index, page, -1) : null),
    [ENGINE_SLIDER_ACTION.NEXT_JUZ]: () => juzStep(page, 1),
    [ENGINE_SLIDER_ACTION.PREVIOUS_JUZ]: () => juzStep(page, -1),
  };
  const actions = [
    ...Object.values(ENGINE_SLIDER_ADJUST).map((name) => ({ name })),
    ...Object.values(ENGINE_SLIDER_ACTION).map((name) => ({
      name,
      label: t(`a11y.quran.slider.${name}`),
    })),
  ];
  const onAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    const name = nativeEvent.actionName;
    const target = isAdjust(name) ? stepPage(page, ADJUST_STEP[name], spread) : named[name]?.();
    if (target != null) onTurn(target);
  };

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  // The screen reader hears the page, or both pages of a spread, with where
  // it sits: its surah and its juz.
  const place = { surah: localizedSurahName(surahForPage(page)), juz: juzLabel(juzForPage(page)) };
  const [first, second] = pagesOfSpread(spreadOf(page)).map((p) => formatNumberToLocale(String(p)));
  const placeText = spread
    ? t("a11y.quran.slider.placeSpread", { first, second, ...place })
    : t("a11y.quran.slider.place", { page: formatNumberToLocale(String(page)), ...place });

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t("quran.goto.page")}
      accessibilityValue={{
        min: 1,
        max: TOTAL_PAGES,
        now: page,
        text: placeText,
      }}
      accessibilityActions={actions}
      onAccessibilityAction={onAction}>
      <GestureDetector gesture={pan}>
        <View
          testID={ENGINE_SLIDER.TRACK}
          style={[styles.touch, { height: size.touch }]}
          onLayout={onLayout}>
          {held && (
            <Animated.View
              testID={ENGINE_SLIDER.READOUT}
              style={[
                styles.readout,
                { bottom: size.touch, minWidth: Math.min(READOUT_MIN, width), maxWidth: width },
                readoutStyle,
              ]}
              onLayout={(e) => readoutWidth.set(e.nativeEvent.layout.width)}
              pointerEvents="none">
              <Material material={MATERIAL.FLOAT} radius="$control" ring>
                <VStack
                  alignItems="center"
                  paddingVertical="$inline"
                  paddingHorizontal="$stack"
                  gap="$0.5">
                  <Text size="xl" bold color="$fg" style={styles.number}>
                    {pagesLabel(held.page, spread)}
                  </Text>
                  <Text
                    size="sm"
                    color="$fg"
                    numberOfLines={1}
                    style={{ fontFamily: metadataFontFamily() }}>
                    {localizedSurahName(surahForPage(held.page))}
                  </Text>
                  <Text size="xs" color="$muted" numberOfLines={1}>
                    {juzLabel(juzForPage(held.page))}
                  </Text>
                  {held.fine && (
                    <Text size="xs" bold color="$accent">
                      {t("quran.slider.fine")}
                    </Text>
                  )}
                </VStack>
              </Material>
            </Animated.View>
          )}
          <VStack height="$1" borderRadius="$pill" overflow="hidden" backgroundColor="$track">
            <Animated.View style={[styles.fill, fillStyle, { backgroundColor: accent }]} />
          </VStack>
          <Animated.View
            testID={ENGINE_SLIDER.THUMB}
            style={[
              styles.handle,
              { top: (size.touch - size.held) / 2, width: size.held, height: size.held },
              handleStyle,
            ]}>
            <VStack flex={1} borderRadius="$pill" backgroundColor="$accent" />
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  // Page 1 sits at the right in every app language.
  touch: { justifyContent: "center", direction: "ltr" },
  fill: { position: "absolute", right: 0, top: 0, bottom: 0 },
  handle: { position: "absolute", left: 0 },
  readout: { position: "absolute", left: 0 },
  number: { fontVariant: ["tabular-nums"] },
});

export default EnginePageSlider;

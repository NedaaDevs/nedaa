import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  StyleSheet,
  View,
  type LayoutRectangle,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { GestureDetector, ScrollView, type PanGesture } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import AthkarTextDisplay from "@/components/athkar/AthkarTextDisplay";
import { FocusGestureMarks } from "@/components/athkar/session/FocusHint";
import { Box } from "@/components/ui/box";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { SpokenStatus } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { TopChrome } from "@/components/ui/top-chrome";
import { VStack } from "@/components/ui/vstack";
import { FOCUS_MOTION, STEP } from "@/constants/AthkarFocus";
import { ATHKAR_LARGE, type FocusSizes } from "@/constants/AthkarLarge";
import { DURATION_MS } from "@/constants/Motion";
import type { FocusStage } from "@/hooks/useFocusStage";
import type { AthkarLarge } from "@/utils/athkarLarge";
import { textAt } from "@/utils/athkarSession";
import type { DhikrText } from "@/utils/athkarText";
import { slotX } from "@/utils/focusGesture";

/** Test ids for the parts every look's Focus stage shares. */
export const FOCUS_STAGE_PART = {
  SURFACE: "focus-stage-surface",
  PLACE: "focus-stage-place",
  PAGER: "focus-stage-pager",
  ROW: "focus-stage-row",
  TEXT: "focus-stage-text",
  TEXT_SCROLL: "focus-stage-text-scroll",
  /** The count, and the line under it. */
  FOOT: "focus-stage-foot",
} as const;

/** The place's opacity at rest: faint, but there to glance at. */
export const FOCUS_PLACE_REST = 0.4;

/** The column for what Focus draws. The surface and the ground keep the whole window. */
export const focusColumn = (large: AthkarLarge | null) =>
  centredAt(large?.column ?? EXPANDED_WIDTH.COLUMN);

/** The dhikr on each side of the place stays drawn, so a drag shows it. */
const NEIGHBOURS = [STEP.PREVIOUS, 0, STEP.NEXT] as const;

const NOWHERE: LayoutRectangle = { x: 0, y: 0, width: 0, height: 0 };

type StageProps = { stage: FocusStage };
type TopProps = StageProps & { period: string; close: ReactNode; audio: ReactNode };

/** The row over the surface: the audio, the session's name and the way out. */
export const FocusTop = ({ stage, period, close, audio }: TopProps) => (
  <TopChrome alignItems="center" gutter="$3.5" keepCentred {...focusColumn(stage.large)}>
    {audio}
    <Text flex={1} size="label" fontWeight="600" color="$mutedSky" textAlign="center">
      {period}
    </Text>
    {close}
  </TopChrome>
);

type SurfaceProps = StageProps & { children: ReactNode };

/** The whole stage as one touch target, and what it says as it changes. */
export const FocusSurface = ({ stage, children }: SurfaceProps) => (
  <>
    <GestureDetector gesture={stage.gesture.gesture}>
      <View
        testID={FOCUS_STAGE_PART.SURFACE}
        style={styles.fill}
        accessible
        role="button"
        accessibilityLabel={stage.label}
        accessibilityHint={stage.hint}
        accessibilityActions={stage.actions}
        onAccessibilityAction={stage.act}>
        {children}
      </View>
    </GestureDetector>
    <SpokenStatus message={stage.spoken.change} />
    <SpokenStatus message={stage.spoken.edge} />
  </>
);

type CountDrag = {
  side: SharedValue<number>;
  down: SharedValue<number>;
  canUndo: boolean;
  reduceMotion: boolean;
};

/** The count under a drag: it fades as the text moves aside, and sinks under an undo. */
export const useCountDrag = ({ side, down, canUndo, reduceMotion }: CountDrag) => {
  const sink = canUndo ? FOCUS_MOTION.SINK : FOCUS_MOTION.SINK_EMPTY;
  return useAnimatedStyle(() => ({
    opacity: 1 - Math.min(Math.abs(side.get()) / FOCUS_MOTION.COUNT_FADE, 1),
    transform: [{ translateY: reduceMotion ? 0 : Math.min(down.get() * sink.SHARE, sink.MAX) }],
  }));
};

type PlaceProps = StageProps & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** The session position: faint at rest, full for a while after a move. */
export const FocusPlace = ({
  stage,
  children,
  style,
  testID = FOCUS_STAGE_PART.PLACE,
}: PlaceProps) => {
  const { placeVisible } = stage;
  const opacity = useSharedValue(FOCUS_PLACE_REST);
  useEffect(() => {
    opacity.set(
      withTiming(placeVisible ? 1 : FOCUS_PLACE_REST, {
        duration: placeVisible ? DURATION_MS.QUICK : DURATION_MS.DISSOLVE,
      })
    );
  }, [placeVisible, opacity]);
  const shown = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View testID={testID} pointerEvents="none" style={[style, shown]}>
      {children}
    </Animated.View>
  );
};

type BodyProps = StageProps & {
  /** The look's count. */
  children: ReactNode;
  /** The colour of the line under the count. */
  ink: "$muted" | "$mutedSky";
  /** A part of the count stands over the dhikr, so the dhikr sits midway, not on the count. */
  midway?: boolean;
};

/** The dhikr and the count: one over the other, or side by side where the window is wide. */
export const FocusBody = ({ stage, children, ink, midway = false }: BodyProps) => {
  const { large, sizes, onTextZone } = stage;
  const beside = large?.beside ?? false;
  // The pager is measured in the body, and the body on the surface.
  const layouts = useRef({ body: NOWHERE, pager: NOWHERE });
  const placed = (part: Partial<{ body: LayoutRectangle; pager: LayoutRectangle }>) => {
    layouts.current = { ...layouts.current, ...part };
    const { body, pager } = layouts.current;
    const top = body.y + pager.y;
    const left = body.x + pager.x;
    onTextZone({ top, bottom: top + pager.height, left, right: left + pager.width });
  };
  const under = midway ? stage.under / 2 : stage.under;
  return (
    <View
      style={beside ? [styles.beside, { width: large?.column }] : styles.fill}
      onLayout={({ nativeEvent }) => placed({ body: nativeEvent.layout })}>
      <FocusPager
        stage={stage}
        midway={midway || beside}
        onLayout={({ nativeEvent }) => placed({ pager: nativeEvent.layout })}
      />
      <VStack
        testID={FOCUS_STAGE_PART.FOOT}
        alignItems="center"
        justifyContent="center"
        paddingHorizontal="$5"
        paddingBottom="$8"
        {...(beside ? { width: large?.foot } : focusColumn(large))}
        {...(under > 0 && { paddingBottom: under })}>
        {children}
        <Box minHeight="$6" marginTop="$3" justifyContent="center">
          {stage.statusLine !== null ? (
            <Text size={sizes.note} fontWeight="500" color={ink} textAlign="center">
              {stage.statusLine}
            </Text>
          ) : (
            stage.hinting && <FocusGestureMarks visible={stage.hintVisible} />
          )}
        </Box>
      </VStack>
    </View>
  );
};

type PagerProps = StageProps & { midway: boolean; onLayout: ViewProps["onLayout"] };

/** The current dhikr between its neighbours, following a side drag. */
const FocusPager = ({ stage, midway, onLayout }: PagerProps) => {
  const { session, place, gesture, width, isRTL, reduceMotion, tall, large, sizes } = stage;
  const { offset, side, arrive } = gesture;

  const rowStyle = useAnimatedStyle(() => {
    const dim = reduceMotion
      ? 1 - Math.min(Math.abs(side.get()) / (FOCUS_MOTION.DIM.SHARE * width), FOCUS_MOTION.DIM.MAX)
      : 1;
    return { opacity: arrive.get() * dim, transform: [{ translateX: offset.get() }] };
  });

  return (
    <View
      testID={FOCUS_STAGE_PART.PAGER}
      style={[styles.pager, large?.beside ? { width } : styles.fill]}
      onLayout={onLayout}>
      <Animated.View testID={FOCUS_STAGE_PART.ROW} style={[StyleSheet.absoluteFill, rowStyle]}>
        {NEIGHBOURS.map((by) => {
          const at = place + by;
          const item = session.items[at];
          if (!item) return null;
          const { id: textId, text } = textAt(item, session.counts);
          return (
            <View
              key={item.id}
              style={[
                StyleSheet.absoluteFill,
                { transform: [{ translateX: slotX(at, width, isRTL) }] },
              ]}>
              <FocusText
                // A group's next text, or a new room, opens at its top with its own measures.
                key={`${textId}:${large?.beside}:${large?.tier}`}
                text={text}
                sizes={sizes.text}
                column={focusColumn(large)}
                onCount={large !== null && !midway}
                here={by === 0}
                scrolls={tall[textId] ?? false}
                alongside={gesture.gesture}
                onTall={(isTall) => stage.onTall(textId, isTall)}
              />
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
};

type FocusTextProps = {
  text: DhikrText;
  /** The sizes it may take, the largest first. */
  sizes: FocusSizes["text"];
  column: ReturnType<typeof focusColumn>;
  /** Sits just above the count, not midway in its space. */
  onCount: boolean;
  /** The current dhikr, not a neighbour. */
  here: boolean;
  /** Taller than its space, as `onTall` last reported. */
  scrolls: boolean;
  /** The surface's touch, which runs beside the scroll. */
  alongside: PanGesture;
  onTall: (tall: boolean) => void;
};

/** Lines taller than their space, past a rounding point. */
const overflows = (space: number, lines: number) => lines > space + 1;

/** One dhikr: the first size it fits, and at the least size it scrolls. */
const FocusText = ({
  text,
  sizes,
  column,
  onCount,
  here,
  scrolls,
  alongside,
  onTall,
}: FocusTextProps) => {
  const [step, setStep] = useState(0);
  // Nothing to choose from is drawn at once; a size still being chosen is not.
  const [settled, setSettled] = useState(sizes.length === 1);
  // Both layouts can land in one batch; a ref holds the other's latest.
  const room = useRef({ space: 0, lines: 0 });
  const measured = (size: Partial<{ space: number; lines: number }>) => {
    room.current = { ...room.current, ...size };
    const { space, lines } = room.current;
    if (space === 0 || lines === 0) return;
    const over = overflows(space, lines);
    if (over && step < sizes.length - 1) {
      room.current.lines = 0;
      setStep(step + 1);
      return;
    }
    setSettled(true);
    onTall(over);
  };
  return (
    <ScrollView
      simultaneousWith={alongside}
      testID={here ? FOCUS_STAGE_PART.TEXT_SCROLL : undefined}
      scrollEnabled={scrolls}
      showsVerticalScrollIndicator={false}
      style={[!settled && styles.unsettled, onCount && styles.onCount]}
      contentContainerStyle={[styles.text, onCount && styles.low]}
      onLayout={({ nativeEvent }) => measured({ space: nativeEvent.layout.height })}>
      <Box
        // Each size reports its own lines.
        key={step}
        testID={here ? FOCUS_STAGE_PART.TEXT : undefined}
        paddingHorizontal="$5"
        paddingVertical="$2"
        {...column}
        onLayout={({ nativeEvent }) => measured({ lines: nativeEvent.layout.height })}>
        <AthkarTextDisplay text={text} {...sizes[step]} fontWeight="600" color="$fg" />
      </Box>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  beside: { flex: 1, flexDirection: "row-reverse", alignSelf: "center" },
  pager: { overflow: "hidden" },
  text: { flexGrow: 1, justifyContent: "center" },
  low: { justifyContent: "flex-end" },
  onCount: { marginBottom: ATHKAR_LARGE.gap },
  unsettled: { opacity: 0 },
});

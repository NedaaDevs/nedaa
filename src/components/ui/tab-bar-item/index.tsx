import { Children, use, useEffect, useRef, useState, type ReactNode } from "react";
import {
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type AnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { getTokenValue } from "tamagui";

import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { Icon, type IconProps } from "@/components/ui/icon";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { SlidingIndicator } from "@/components/ui/sliding-indicator";
import {
  FOLD_STRETCH,
  FOLDED_FROM,
  foldGeometry,
  foldShape,
  foldStretch,
  TabBarFoldContext,
} from "@/components/ui/tab-bar-item/fold";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { SPRING } from "@/constants/Motion";
import { TAB_BAR_SIDE_GAP } from "@/constants/TabBar";
import { useRTL } from "@/contexts/RTLContext";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the bar's parts. */
export const TAB_BAR_ITEM_PART = {
  SLOT: "tab-bar-slot",
  TRACK: "tab-bar-track",
  INDICATOR: "tab-bar-indicator",
  ICON: "tab-bar-icon",
  /** The pill's frame, which narrows as the bar folds. */
  PILL: "tab-bar-pill",
  LABEL: "tab-bar-label",
  /** The round button that stands for the folded bar. */
  BUTTON: "tab-bar-button",
  /** A tab's place in the bar, which fades or travels as the bar folds. */
  PLACE: "tab-bar-place",
  /** The mini player's place, which joins the bar's row when it folds. */
  DOCK: "tab-bar-dock",
} as const;

/** Takes animated props, which the round button and the pill switch. */
const FoldView = Animated.createAnimatedComponent(View);

/** Touches and the accessibility tree, for a part shown while `shown` holds. */
const reachable = (shown: boolean, open: "auto" | "box-none") => {
  "worklet";
  return {
    pointerEvents: shown ? open : ("none" as const),
    accessibilityElementsHidden: !shown,
    importantForAccessibility: shown ? ("auto" as const) : ("no-hide-descendants" as const),
  };
};

/** The track's inset around its tabs, as a space token. */
const TRACK_INSET = "$1";

/**
 * The room the bar and the mini player's dock share: the bar's cap and its side gaps.
 * The gaps stay inside it, because a margin beside a full width would overflow.
 */
const barFrame = () =>
  centredAt(EXPANDED_WIDTH.TAB_BAR + 2 * getTokenValue(TAB_BAR_SIDE_GAP, "space"));

/** The size an icon pops from when its tab is chosen. */
const ICON_POP_FROM = 0.92;

type IndicatorProps = {
  index: number;
  count: number;
  trackWidth: number;
  /** Narrows the pill into the button's circle as the bar folds. */
  fold?: AnimatedStyle<ViewStyle>;
};

/** The accent pill under the chosen tab. */
const Indicator = ({ index, count, trackWidth, fold }: IndicatorProps) => {
  const tint = useThemeColor("$accentTint");
  return (
    <SlidingIndicator
      testID={TAB_BAR_ITEM_PART.INDICATOR}
      index={index}
      count={count}
      trackWidth={trackWidth}
      inset={getTokenValue(TRACK_INSET, "space")}
      gap={0}
      style={{ borderRadius: getTokenValue("$pill", "radius"), backgroundColor: tint }}
      fold={fold}
    />
  );
};

/** How the bar folds into one round button while a list scrolls. */
export type TabBarFold = {
  /** 0 open, 1 closed. */
  progress: SharedValue<number>;
  /** Cross-fades the pill and the button where they stand, with no travel. */
  fade: boolean;
  /** The button stands for the chosen tab; a tap opens the bar. */
  button: { icon: IconProps["as"]; label: string; hint: string; onPress: () => void };
};

type FoldButtonProps = TabBarFold & { side: number; inset: number };

/** The round button at the start edge: a touch target, drawn only when fading. */
const FoldButton = ({ progress, fade, button, side, inset }: FoldButtonProps) => {
  const tint = useThemeColor("$accentTint");
  const shown = useAnimatedStyle(() => ({ opacity: fade ? progress.get() : 1 }));
  const props = useAnimatedProps(() => reachable(progress.get() >= FOLDED_FROM, "auto"));
  const mark = side - 2 * inset;

  return (
    <FoldView
      testID={TAB_BAR_ITEM_PART.BUTTON}
      style={[styles.button, { width: side, height: side }, shown]}
      animatedProps={props}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={button.label}
        accessibilityHint={button.hint}
        onPress={button.onPress}
        width={side}
        height={side}
        borderRadius="$pill"
        alignItems="center"
        justifyContent="center"
        backgroundColor="transparent">
        {fade ? (
          <>
            <Material
              material={MATERIAL.BAR}
              radius="$pill"
              ring
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
            <View
              pointerEvents="none"
              style={{
                width: mark,
                height: mark,
                borderRadius: mark / 2,
                backgroundColor: tint,
                alignItems: "center",
                justifyContent: "center",
              }}>
              <Icon as={button.icon} size="xl" color="$accentText" />
            </View>
          </>
        ) : null}
      </Pressable>
    </FoldView>
  );
};

type FoldItemProps = {
  progress?: SharedValue<number>;
  fade: boolean;
  selected: boolean;
  /** A tab's measured width, kept fixed while the pill narrows. */
  width?: number;
  /** How far the chosen tab moves to the button, toward the start edge. */
  travel: number;
  children: ReactNode;
};

/** One tab's place in the bar: the chosen one travels, the others fade. */
const FoldItem = ({ progress, fade, selected, width, travel, children }: FoldItemProps) => {
  const { isRTL } = useRTL();
  const fold = useAnimatedStyle(() => {
    if (progress === undefined || fade) return {};
    const p = progress.get();
    if (!selected) return { opacity: 1 - foldStretch(p, FOLD_STRETCH.OTHERS) };
    // Subtracting from 0 keeps an unmoved tab at 0, never -0.
    const x = travel * foldShape(p);
    return { transform: [{ translateX: isRTL ? 0 - x : x }] };
  });
  return (
    <Animated.View
      testID={TAB_BAR_ITEM_PART.PLACE}
      style={[width === undefined ? styles.grow : { width }, fold]}>
      {children}
    </Animated.View>
  );
};

type TabBarProps = {
  accessibilityLabel?: string;
  /** The chosen tab's place in the bar; outside it, no pill draws. */
  selectedIndex: number;
  count: number;
  /** The bar's gap above the screen's bottom edge. */
  edgeGap?: number;
  /** Folds the bar into one round button; without it the bar stays open. */
  fold?: TabBarFold;
  children: ReactNode;
};

/** The floating pill that holds the tabs, the chosen one on an accent pill. */
export const TabBar = ({
  accessibilityLabel,
  selectedIndex,
  count,
  edgeGap = 0,
  fold,
  children,
}: TabBarProps) => {
  const { direction } = useRTL();
  const [trackWidth, setTrackWidth] = useState(0);
  const inset = getTokenValue(TRACK_INSET, "space");
  const side = getTokenValue("$16", "size");
  const sideGap = getTokenValue(TAB_BAR_SIDE_GAP, "space");
  const progress = fold?.progress;
  const fade = fold?.fade ?? false;
  const measured = trackWidth > 0;
  const chosen = selectedIndex >= 0 && selectedIndex < count;
  const { tab, offset, mark, travel } = foldGeometry({
    trackWidth,
    inset,
    count,
    index: Math.max(selectedIndex, 0),
    side,
  });
  // Tabs keep their width while the pill narrows, so nothing reflows.
  const narrows = progress !== undefined && !fade && measured;

  const pill = useAnimatedStyle(() => {
    if (progress === undefined) return {};
    if (fade) return { opacity: 1 - progress.get() };
    if (!measured) return {};
    return { width: trackWidth - (trackWidth - side) * foldShape(progress.get()) };
  });
  const pillProps = useAnimatedProps(() =>
    reachable(progress === undefined || progress.get() < FOLDED_FROM, "box-none")
  );
  const indicatorFold = useAnimatedStyle(() => {
    if (!narrows || progress === undefined) return {};
    const shape = foldShape(progress.get());
    return { marginStart: (0 - offset) * shape, width: tab + (mark - tab) * shape };
  });
  const foldState = progress === undefined ? null : { progress, fade };

  return (
    <View pointerEvents="box-none" style={barFrame()}>
      {/* The slot holds the bar's side gaps and its gap above the edge. Its width is
          the open pill's, and the tabs share it. */}
      <View
        testID={TAB_BAR_ITEM_PART.SLOT}
        pointerEvents="box-none"
        onLayout={({ nativeEvent }: LayoutChangeEvent) => setTrackWidth(nativeEvent.layout.width)}
        style={{
          direction,
          marginStart: sideGap,
          marginEnd: sideGap,
          marginBottom: edgeGap,
        }}>
        <FoldView
          testID={TAB_BAR_ITEM_PART.PILL}
          style={[{ alignSelf: narrows ? "flex-start" : "stretch" }, pill]}
          animatedProps={pillProps}>
          {/* No blur target, so Android draws the float colour opaque. */}
          <Material
            testID={TAB_BAR_ITEM_PART.TRACK}
            material={MATERIAL.BAR}
            radius="$pill"
            ring
            accessibilityRole="tablist"
            accessibilityLabel={accessibilityLabel}
            // Set here too, so a host in another direction still mirrors the row.
            style={{
              direction,
              flexDirection: "row",
              height: side,
              padding: inset,
            }}>
            {measured && chosen ? (
              <Indicator
                index={selectedIndex}
                count={count}
                trackWidth={trackWidth}
                fold={indicatorFold}
              />
            ) : null}
            <TabBarFoldContext value={foldState}>
              {Children.toArray(children).map((child, index) => (
                <FoldItem
                  key={index}
                  progress={progress}
                  fade={fade}
                  selected={index === selectedIndex}
                  width={narrows ? tab : undefined}
                  travel={travel}>
                  {child}
                </FoldItem>
              ))}
            </TabBarFoldContext>
          </Material>
        </FoldView>
        {fold ? <FoldButton {...fold} side={side} inset={inset} /> : null}
      </View>
    </View>
  );
};

type TabBarDockProps = {
  /** The bar's fold; without it the dock stays above the bar. */
  progress?: SharedValue<number>;
  /** The bar cross-fades in place, so the dock stays where it is. */
  fade: boolean;
  /** Off where the bar is hidden, so the player takes the page's width. */
  overBar?: boolean;
  children: ReactNode;
};

/**
 * The mini player's place above the bar. As the bar folds it drops into the
 * bar's row beside the round button, on the same progress, so the two never part.
 */
export const TabBarDock = ({ progress, fade, overBar = true, children }: TabBarDockProps) => {
  const [height, setHeight] = useState(0);
  const side = getTokenValue("$16", "size");
  const beside = side + getTokenValue("$2", "space");
  const dock = useAnimatedStyle(() => {
    if (progress === undefined || fade) return {};
    const shape = foldShape(progress.get());
    // From the dock's centre to the bar row's, which sits just below it.
    return {
      marginStart: beside * shape,
      transform: [{ translateY: ((height + side) / 2) * shape }],
    };
  });
  return (
    <View pointerEvents="box-none" style={overBar && barFrame()}>
      <Animated.View
        testID={TAB_BAR_ITEM_PART.DOCK}
        pointerEvents="box-none"
        onLayout={({ nativeEvent }: LayoutChangeEvent) => setHeight(nativeEvent.layout.height)}
        style={dock}>
        {children}
      </Animated.View>
    </View>
  );
};

type Props = {
  label: string;
  icon: IconProps["as"];
  selected: boolean;
  onPress: (event?: GestureResponderEvent) => void;
};

export const TabBarItem = ({ label, icon, selected, onPress }: Props) => {
  const colour = selected ? "$accentText" : "$muted";
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const wasSelected = useRef(selected);
  const fold = use(TabBarFoldContext);
  const gap = getTokenValue("$0.5", "space");
  // The icon sits above the tab's centre by half the label and its gap.
  const [lift, setLift] = useState(0);
  const progress = fold?.progress;
  const narrows = progress !== undefined && !fold?.fade;

  // The icon pops once as its tab is chosen; it rests on the first draw.
  useEffect(() => {
    const chosen = selected && !wasSelected.current;
    wasSelected.current = selected;
    if (!chosen || reduced) return;
    scale.set(ICON_POP_FROM);
    scale.set(withSpring(1, SPRING.SNAP));
  }, [selected, reduced, scale]);

  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const labelFold = useAnimatedStyle(() =>
    narrows && progress ? { opacity: 1 - foldStretch(progress.get(), FOLD_STRETCH.LABELS) } : {}
  );
  // The chosen icon settles to the button's centre as its label fades.
  const iconFold = useAnimatedStyle(() =>
    narrows && progress && selected
      ? { transform: [{ translateY: lift * foldShape(progress.get()) }] }
      : {}
  );

  return (
    <Pressable
      target="tab"
      role="tab"
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      flex={1}
      alignItems="center"
      justifyContent="center"
      gap="$0.5"
      paddingHorizontal="$0.5"
      borderRadius="$pill"
      backgroundColor="transparent">
      <Animated.View pointerEvents="none" style={iconFold}>
        <Animated.View testID={TAB_BAR_ITEM_PART.ICON} style={pop}>
          <Icon as={icon} size="xl" color={colour} />
        </Animated.View>
      </Animated.View>
      <Animated.View
        testID={TAB_BAR_ITEM_PART.LABEL}
        style={labelFold}
        onLayout={({ nativeEvent }: LayoutChangeEvent) =>
          setLift((nativeEvent.layout.height + gap) / 2)
        }>
        <Text size="sm" fontWeight="600" color={colour} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  grow: { flex: 1 },
  button: { position: "absolute", top: 0, start: 0 },
});

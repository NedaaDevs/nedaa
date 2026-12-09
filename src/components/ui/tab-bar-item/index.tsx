import { useEffect, useRef, useState, type ReactNode } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { getTokenValue } from "tamagui";

import { Box } from "@/components/ui/box";
import { EXPANDED_WIDTH, useCentredOnExpanded } from "@/components/ui/expanded";
import { Icon, type IconProps } from "@/components/ui/icon";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { SlidingIndicator } from "@/components/ui/sliding-indicator";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { SPRING } from "@/constants/Motion";
import { useRTL } from "@/contexts/RTLContext";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the bar's parts. */
export const TAB_BAR_ITEM_PART = {
  SLOT: "tab-bar-slot",
  TRACK: "tab-bar-track",
  INDICATOR: "tab-bar-indicator",
  ICON: "tab-bar-icon",
} as const;

/** The track's inset around its tabs, as a space token. */
const TRACK_INSET = "$1";

/** The size an icon pops from when its tab is chosen. */
const ICON_POP_FROM = 0.92;

type IndicatorProps = { index: number; count: number; trackWidth: number };

/** The accent pill under the chosen tab. */
const Indicator = ({ index, count, trackWidth }: IndicatorProps) => {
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
    />
  );
};

type TabBarProps = {
  accessibilityLabel?: string;
  /** The chosen tab's place in the bar; outside it, no pill draws. */
  selectedIndex: number;
  count: number;
  /** The bar's gap above the screen's bottom edge. */
  edgeGap?: number;
  children: ReactNode;
};

/** The floating pill that holds the tabs, the chosen one on an accent pill. */
export const TabBar = ({
  accessibilityLabel,
  selectedIndex,
  count,
  edgeGap = 0,
  children,
}: TabBarProps) => {
  const { direction } = useRTL();
  const [trackWidth, setTrackWidth] = useState(0);
  const inset = getTokenValue(TRACK_INSET, "space");
  const sideGap = getTokenValue("$3.5", "space");
  const centred = useCentredOnExpanded(EXPANDED_WIDTH.TAB_BAR);

  return (
    // The slot holds the bar's place: its insets, its gap above the edge, its cap
    // on a wide window. The pill fills it, so its width and place come from here.
    <View
      testID={TAB_BAR_ITEM_PART.SLOT}
      pointerEvents="box-none"
      style={{ marginStart: sideGap, marginEnd: sideGap, marginBottom: edgeGap, ...centred }}>
      {/* No blur target, so Android draws the float colour opaque. */}
      <Material
        testID={TAB_BAR_ITEM_PART.TRACK}
        material={MATERIAL.BAR}
        radius="$pill"
        ring
        accessibilityRole="tablist"
        accessibilityLabel={accessibilityLabel}
        // The tabs share the measured width, so the pill re-measures as it resizes.
        onLayout={({ nativeEvent }: LayoutChangeEvent) => setTrackWidth(nativeEvent.layout.width)}
        // Set here too, so a host in another direction still mirrors the row.
        style={{
          direction,
          flexDirection: "row",
          height: getTokenValue("$16", "size"),
          padding: inset,
        }}>
        {trackWidth > 0 && selectedIndex >= 0 && selectedIndex < count ? (
          <Indicator index={selectedIndex} count={count} trackWidth={trackWidth} />
        ) : null}
        {children}
      </Material>
    </View>
  );
};

type Props = {
  label: string;
  icon: IconProps["as"];
  selected: boolean;
  onPress: () => void;
};

export const TabBarItem = ({ label, icon, selected, onPress }: Props) => {
  const colour = selected ? "$accentText" : "$muted";
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const wasSelected = useRef(selected);

  // The icon pops once as its tab is chosen; it rests on the first draw.
  useEffect(() => {
    const chosen = selected && !wasSelected.current;
    wasSelected.current = selected;
    if (!chosen || reduced) return;
    scale.set(ICON_POP_FROM);
    scale.set(withSpring(1, SPRING.SNAP));
  }, [selected, reduced, scale]);

  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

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
      <Box pointerEvents="none">
        <Animated.View testID={TAB_BAR_ITEM_PART.ICON} style={pop}>
          <Icon as={icon} size="xl" color={colour} />
        </Animated.View>
      </Box>
      <Text size="sm" fontWeight="600" color={colour} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
};

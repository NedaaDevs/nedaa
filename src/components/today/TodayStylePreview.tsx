import { useEffect, useEffectEvent, useRef } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { PrayerGrid } from "@/components/today/PrayerGrid";
import { TodayHero } from "@/components/today/TodayHero";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { DURATION_MS } from "@/constants/Motion";
import { TODAY_STYLE } from "@/constants/Today";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { usePreferencesStore } from "@/stores/preferences";

export const TODAY_STYLE_PREVIEW_PART = {
  ROOT: "today-style-preview",
} as const;

const NO_TOUCHES = { pointerEvents: "none" } as const;

/** Today's head in the chosen style; Simple adds the lit card and its bar. */
export const TodayStylePreview = () => {
  const todayStyle = usePreferencesStore((state) => state.todayStyle);

  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  const shown = useRef(todayStyle);
  // A new style fades in over the old one's place; Reduce Motion swaps at once.
  const fade = useEffectEvent(() => {
    if (shown.current === todayStyle) return;
    shown.current = todayStyle;
    if (reduced) return;
    opacity.set(0);
    opacity.set(withTiming(1, { duration: DURATION_MS.GENTLE }));
  });
  useEffect(() => {
    fade();
  }, [todayStyle]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View testID={TODAY_STYLE_PREVIEW_PART.ROOT} style={style}>
      <VStack gap="$3.5">
        <TodayHero todayStyle={todayStyle} />
        {todayStyle === TODAY_STYLE.SIMPLE ? (
          // The countdown names the prayer; its card here only shows the bar.
          <View style={NO_TOUCHES} {...HIDDEN_FROM_READER}>
            <PrayerGrid nextOnly progress />
          </View>
        ) : null}
      </VStack>
    </Animated.View>
  );
};

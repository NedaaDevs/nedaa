import { useRef, useState } from "react";
import { Platform, StyleSheet, useColorScheme, useWindowDimensions, View } from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { RisingPanel } from "@/components/splash/RisingPanel";
import { SplashMark } from "@/components/splash/SplashMark";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { NATIVE_SCHEME } from "@/constants/Appearance";
import { BRIGHTNESS } from "@/constants/Palette";
import {
  SPLASH_GROUND,
  SPLASH_LOGO_SIZE,
  SPLASH_MARK,
  SPLASH_PART,
  SPLASH_REVEAL,
} from "@/constants/Splash";
import { PlatformType } from "@/enums/app";

const { RISE_MS, DISSOLVE_MS, MAX_STEP_MS, GROUND_EDGE, MARK_EDGE } = SPLASH_REVEAL;
const RISE = Easing.out(Easing.quad);
const FADE = Easing.out(Easing.sin);

/**
 * The brightness the native splash shows when it leaves. iOS redraws it when the
 * app pins its own theme; Android keeps the one it launched with.
 */
const useSplashBrightness = () => {
  const scheme = useColorScheme();
  const [atLaunch] = useState(scheme);
  const shown = Platform.OS === PlatformType.ANDROID ? atLaunch : scheme;
  return shown === NATIVE_SCHEME.DARK ? BRIGHTNESS.DARK : BRIGHTNESS.LIGHT;
};

type Props = {
  /** The cover is laid out, so the native splash can go. */
  onCovering: () => void;
  onDone: () => void;
};

/**
 * The still splash drawn over the ready app. Its ground lifts off the app's own
 * sky while the logo, in place, dissolves from its base up.
 */
export const SplashCover = ({ onCovering, onDone }: Props) => {
  const brightness = useSplashBrightness();
  const { width, height } = useWindowDimensions();
  const started = useRef(false);

  // The app's first screen mounts in one long frame as this begins. Time drawn,
  // not time passed, moves the motion, so it waits that frame out.
  const drawn = useSharedValue(0);
  const clock = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (drawn.get() >= RISE_MS) return;
    const next = drawn.get() + Math.min(timeSincePreviousFrame ?? 0, MAX_STEP_MS);
    drawn.set(next);
    if (next >= RISE_MS) scheduleOnRN(onDone);
  }, false);
  const rise = useDerivedValue(() => RISE(Math.min(1, drawn.get() / RISE_MS)));
  const dissolve = useDerivedValue(() => FADE(Math.min(1, drawn.get() / DISSOLVE_MS)));
  const clearing = useAnimatedStyle(() => ({
    opacity: 1 - FADE(Math.min(1, drawn.get() / RISE_MS)),
  }));

  const start = () => {
    if (started.current) return;
    started.current = true;
    onCovering();
    clock.setActive(true);
  };

  return (
    <View
      testID={SPLASH_PART.COVER}
      {...HIDDEN_FROM_READER}
      pointerEvents="none"
      onLayout={start}
      style={styles.cover}>
      <Animated.View testID={SPLASH_PART.GROUND} style={[StyleSheet.absoluteFill, clearing]}>
        <RisingPanel
          testID={SPLASH_PART.GROUND_EDGE}
          color={SPLASH_GROUND[brightness]}
          width={width}
          height={height}
          edge={GROUND_EDGE}
          rise={rise}
        />
      </Animated.View>
      <MaskedView
        testID={SPLASH_PART.LOGO}
        style={styles.logo}
        maskElement={
          <RisingPanel
            testID={SPLASH_PART.MARK_EDGE}
            color={SPLASH_MARK[brightness]}
            width={SPLASH_LOGO_SIZE}
            height={SPLASH_LOGO_SIZE}
            edge={MARK_EDGE}
            rise={dissolve}
          />
        }>
        <SplashMark color={SPLASH_MARK[brightness]} />
      </MaskedView>
    </View>
  );
};

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  logo: { width: SPLASH_LOGO_SIZE, height: SPLASH_LOGO_SIZE },
});

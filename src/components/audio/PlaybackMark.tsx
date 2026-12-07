import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { Pause } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the mark each playback state draws. */
export const PLAYBACK_MARK_PART = {
  PLAYING: "playback-mark-playing",
  PAUSED: "playback-mark-paused",
} as const;

/** The mark's height, in points. */
export const PLAYBACK_MARK_SIZE = 15;

const BAR_WIDTH = 3;
/** Each bar's resting height, as a share of the mark. */
const BAR_SHARES = [0.6, 1, 0.75] as const;
/** The lowest a moving bar falls, as a share of its resting height. */
const BAR_LOW = 0.45;
/** One bar's fall or rise, in ms; each bar keeps its own pace. */
const BAR_PACES = [520, 680, 600] as const;

const Bar = ({ share, pace, still }: { share: number; pace: number; still: boolean }) => {
  const scale: SharedValue<number> = useSharedValue(1);

  useEffect(() => {
    if (still) {
      cancelAnimation(scale);
      scale.set(1);
      return;
    }
    scale.set(withRepeat(withTiming(BAR_LOW, { duration: pace }), -1, true));
    return () => cancelAnimation(scale);
  }, [still, pace, scale]);

  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: scale.get() }] }));

  return (
    // Scales from the baseline, as a level meter moves.
    <Animated.View style={[{ transformOrigin: "bottom" }, style]}>
      <Box
        width={BAR_WIDTH}
        height={PLAYBACK_MARK_SIZE * share}
        borderRadius="$pill"
        backgroundColor="$accent"
      />
    </Animated.View>
  );
};

/** Three bars that move while audio plays; still under Reduce Motion. */
export const PlayingBars = () => {
  const still = useReducedMotion();
  return (
    <HStack
      testID={PLAYBACK_MARK_PART.PLAYING}
      alignItems="flex-end"
      gap={2}
      height={PLAYBACK_MARK_SIZE}
      aria-hidden>
      {BAR_SHARES.map((share, index) => (
        <Bar key={share} share={share} pace={BAR_PACES[index]} still={still} />
      ))}
    </HStack>
  );
};

/** The playing bars, or a pause icon; the text beside it says the state. */
export const PlaybackMark = ({ playing }: { playing: boolean }) =>
  playing ? (
    <PlayingBars />
  ) : (
    <Box testID={PLAYBACK_MARK_PART.PAUSED} aria-hidden>
      <Icon as={Pause} size={PLAYBACK_MARK_SIZE} color="$fg" />
    </Box>
  );

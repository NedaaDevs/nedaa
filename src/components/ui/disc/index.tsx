import type { ViewStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";

type DiscProps = {
  radius: number;
  /** Its place, colour and motion. */
  style: AnimatedStyle<ViewStyle>;
};

/** A full circle, placed by its top left corner and moved by its style. */
export const Disc = ({ radius, style }: DiscProps) => (
  <Animated.View
    style={[
      { position: "absolute", top: 0, left: 0 },
      { width: 2 * radius, height: 2 * radius, borderRadius: radius },
      style,
    ]}
  />
);

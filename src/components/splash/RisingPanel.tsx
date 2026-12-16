import Animated, { useAnimatedStyle, type DerivedValue } from "react-native-reanimated";

import { softEdgeImage } from "@/utils/splashReveal";

type Props = {
  testID: string;
  color: string;
  /** The frame it fills while `rise` is 0. */
  width: number;
  height: number;
  /** The soft edge below the frame, as a share of its height. */
  edge: number;
  /** 0 to 1: up and out of the frame. */
  rise: DerivedValue<number>;
};

/** A block of colour that lifts out of its frame, its soft lower edge last. */
export const RisingPanel = ({ testID, color, width, height, edge, rise }: Props) => {
  const edgeHeight = height * edge;
  const panelHeight = height + edgeHeight;
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: -rise.get() * panelHeight }],
  }));
  return (
    <Animated.View
      testID={testID}
      style={[
        {
          width,
          height: panelHeight,
          experimental_backgroundImage: softEdgeImage(color, height, edgeHeight),
        },
        lift,
      ]}
    />
  );
};

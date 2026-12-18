import { StyleSheet, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { usePageSwipe } from "@/components/quran/engine/usePageSwipe";

export const surroundSwipeId = (unit: number) => `engine-surround-swipe-${unit}`;

type EnginePageSurroundProps = {
  /** The page in hand, or the spread where two pages face. */
  unit: number;
  onSwipe?: (pages: number) => void;
  zoomed: boolean;
};

// The paper around a page narrower than the screen. It lies under the page, so
// it takes only the drags that start beside it.
const EnginePageSurround = ({ unit, onSwipe, zoomed }: EnginePageSurroundProps) => {
  const id = surroundSwipeId(unit);
  const swipe = usePageSwipe(id, onSwipe, zoomed);
  return (
    <GestureDetector gesture={swipe}>
      <View testID={id} accessible={false} focusable={false} style={StyleSheet.absoluteFill} />
    </GestureDetector>
  );
};

export default EnginePageSurround;

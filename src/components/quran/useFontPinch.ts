import { Gesture } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";

import { pinchFontSize } from "@/utils/readerMeasure";

/** A pinch that steps the text size from the size it began at. */
export const useFontPinch = (fontSize: number, onChange?: (size: number) => void) => {
  const base = useSharedValue(fontSize);
  // One update per step, not one per frame.
  const applied = useSharedValue(fontSize);
  return Gesture.Pinch()
    .runOnJS(true)
    .onBegin(() => {
      base.set(fontSize);
      applied.set(fontSize);
    })
    .onUpdate((e) => {
      const next = pinchFontSize(base.get(), e.scale);
      if (next === applied.get()) return;
      applied.set(next);
      onChange?.(next);
    });
};

import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";

export type Frame = { width: number; height: number };

// A view's own laid-out size: null until its first layout with a size. A
// view inside a collapsed parent lays out at zero; that is not a size.
export const useMeasuredFrame = () => {
  const [frame, setFrame] = useState<Frame | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setFrame((prev) =>
      prev?.width === width && prev.height === height ? prev : { width, height }
    );
  };
  return { frame, onLayout };
};

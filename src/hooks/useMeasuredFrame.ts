import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";

export type Frame = { width: number; height: number };

// A view's own laid-out size: null until its first layout.
export const useMeasuredFrame = () => {
  const [frame, setFrame] = useState<Frame | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setFrame((prev) =>
      prev?.width === width && prev.height === height ? prev : { width, height }
    );
  };
  return { frame, onLayout };
};

import { useState } from "react";
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
  type EdgeInsets,
} from "react-native-safe-area-context";

/**
 * The safe area, with its top kept at the tallest this window has had. Android,
 * and an iPhone with a Home button, drop the top inset while the status bar is
 * hidden; a page sized from the steady one stays put.
 */
export const useSteadyTopInsets = (): EdgeInsets => {
  const insets = useSafeAreaInsets();
  // Set in the same update as the insets, so an old top never joins a new size.
  const { width, height } = useSafeAreaFrame();
  const [kept, setKept] = useState({ top: insets.top, width, height });
  const sameWindow = kept.width === width && kept.height === height;
  const top = sameWindow ? Math.max(kept.top, insets.top) : insets.top;
  if (!sameWindow || top !== kept.top) setKept({ top, width, height });
  return { ...insets, top };
};

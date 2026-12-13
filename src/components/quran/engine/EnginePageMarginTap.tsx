import type { ReactNode } from "react";
import { Pressable } from "react-native";

import { TAP_MAX_MS } from "@/utils/readerGestures";

export const ENGINE_MARGIN_TAP = {
  HEAD: "engine-margin-tap-head",
  FOOT: "engine-margin-tap-foot",
} as const;
export type EngineMarginTapPart = (typeof ENGINE_MARGIN_TAP)[keyof typeof ENGINE_MARGIN_TAP];

const noHold = () => {};

type EnginePageMarginTapProps = {
  part: EngineMarginTapPart;
  onTap?: () => void;
  children: ReactNode;
};

// A tap on the page's own head or number band, which the engine does not
// draw, reaches the reader as a page tap. The page view speaks for the page.
const EnginePageMarginTap = ({ part, onTap, children }: EnginePageMarginTapProps) =>
  onTap ? (
    <Pressable
      testID={part}
      onPress={onTap}
      // A hold is no tap, wherever the reader sends it.
      onLongPress={noHold}
      delayLongPress={TAP_MAX_MS}
      accessible={false}
      focusable={false}
      android_disableSound>
      {children}
    </Pressable>
  ) : (
    children
  );

export default EnginePageMarginTap;

import { useEffect, useEffectEvent, useState } from "react";
import { Platform, type AccessibilityActionEvent } from "react-native";

import { usePressRetention } from "@/components/ui/pressable/retention";
import { PlatformType } from "@/enums/app";

const A11Y_ACTION = { ACTIVATE: "activate" } as const;

type HoldOptions = {
  durationMs: number;
  onHeld: () => void;
  /** False refuses a new hold and ends one under way. */
  enabled?: boolean;
  /** Runs as a hold starts, such as a haptic. */
  onStart?: () => void;
  /** Runs every `ms` while held; it stops as the hold completes. */
  tick?: { ms: number; onTick: () => void };
};

/** A press that acts once held for `durationMs`; it ends with the finger. */
export const useHold = ({ durationMs, onHeld, enabled = true, onStart, tick }: HoldOptions) => {
  const [holding, setHolding] = useState(false);
  const retention = usePressRetention(() => setHolding(false));
  const active = holding && enabled;

  // Ends the hold first, so work that follows cannot restart it under the finger.
  const held = useEffectEvent(() => {
    setHolding(false);
    onHeld();
  });

  const ticked = useEffectEvent(() => tick?.onTick());
  const tickMs = tick?.ms;

  useEffect(() => {
    if (!active) return;
    const ticks = tickMs ? setInterval(() => ticked(), tickMs) : undefined;
    const done = setTimeout(() => {
      clearInterval(ticks);
      held();
    }, durationMs);
    return () => {
      clearInterval(ticks);
      clearTimeout(done);
    };
  }, [active, durationMs, tickMs]);

  // Press-in is gated, press-out never is, so a hold always ends with the finger.
  return {
    active,
    pressProps: {
      onPressIn: enabled
        ? () => {
            onStart?.();
            setHolding(true);
          }
        : undefined,
      onPressOut: () => setHolding(false),
      ...retention,
    },
  };
};

// A TalkBack double-tap arrives as an action, VoiceOver's as a tap; VoiceOver
// would list the action in its rotor under its raw English name.
export const screenReaderActivate = (onActivate: () => void) => ({
  accessibilityActions:
    Platform.OS === PlatformType.ANDROID ? [{ name: A11Y_ACTION.ACTIVATE }] : undefined,
  onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === A11Y_ACTION.ACTIVATE) onActivate();
  },
  onAccessibilityTap: onActivate,
});

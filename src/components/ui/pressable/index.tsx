import { forwardRef } from "react";
import type { ViewInstance } from "react-native";
import { styled, View } from "tamagui";
import type { GetProps } from "tamagui";

import { DESIGN_LIGHT } from "@/constants/DesignSystem";

/** How far a control fades under a finger. */
export const PRESSED_OPACITY = 0.7;

/** The package's focus width; both themes declare the same. */
const FOCUS_WIDTH = parseFloat(DESIGN_LIGHT.semantic["size.focus-width"]);

/**
 * The keyboard focus ring: `$accentText` at the package's width, drawn inside
 * the control's own edge, so a parent that clips never cuts it and focus moves no layout.
 * Android reports keyboard focus only; iOS draws its own ring.
 */
export const FOCUS_RING = {
  outlineColor: "$accentText",
  outlineWidth: FOCUS_WIDTH,
  outlineOffset: -FOCUS_WIDTH,
  outlineStyle: "solid",
} as const;

const PressableFrame = styled(View, {
  name: "Pressable",
  // A View carrying a role is not yet an accessibility element.
  accessible: true,
  minHeight: "$target",
  minWidth: "$target",
  pressStyle: {
    opacity: PRESSED_OPACITY,
  },
  focusStyle: FOCUS_RING,
  variants: {
    /** The tab bar sits above the platform floor; everything else sits on it. */
    target: {
      default: { minHeight: "$target", minWidth: "$target" },
      tab: { minHeight: "$targetTab", minWidth: "$targetTab" },
    },
    /** An accent fill shares the ring's hue, so its ring takes the ground's. */
    accent: {
      true: { backgroundColor: "$accent", focusStyle: { ...FOCUS_RING, outlineColor: "$bg" } },
    },
    disabled: {
      true: {
        opacity: 0.4,
      },
    },
  } as const,
});

// Tamagui's native press handler reads `delayLongPress` but leaves it off the view's props.
type PressableProps = GetProps<typeof PressableFrame> & { delayLongPress?: number };

/**
 * `disabled` is a style variant, which Tamagui consumes rather than forwarding to the
 * view, so the handlers are dropped here too — otherwise the control dims to 40% and
 * still responds to touch.
 */
// The ref is the native view, so a sheet can hand reader focus back to it.
const Pressable = forwardRef<ViewInstance, PressableProps>(
  ({ onPress, onLongPress, disabled, accessibilityState, role, ...props }, ref) => (
    <PressableFrame
      ref={ref}
      // A button unless the caller names a role; `role` would override theirs.
      role={role ?? (props.accessibilityRole ? undefined : "button")}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      onLongPress={disabled ? undefined : onLongPress}
      accessibilityState={{ disabled: Boolean(disabled), ...accessibilityState }}
      {...props}
    />
  )
);

Pressable.displayName = "Pressable";

export { Pressable };
export type { PressableProps };

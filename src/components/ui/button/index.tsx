import React from "react";
import { ActivityIndicator, Platform } from "react-native";
import { resolveIconSize, type IconSize } from "@/components/ui/icon";
import { PlatformType } from "@/enums/app";
import { buttonLabelFontSize } from "@/components/ui/button/sizing";
import {
  BUTTON_INTENT,
  BUTTON_INTENT_COLORS,
  DISABLED_OPACITY,
  inkOf,
  LINK_TONE,
  type ButtonIntent,
  type LinkTone,
} from "@/components/ui/button/intents";
import type { ColorToken } from "@/constants/Palette";
import { useTextScale } from "@/hooks/useTextScale";
import {
  getTokenValue,
  styled,
  View,
  XStack,
  YStack,
  Text as TamaguiText,
  createStyledContext,
  withStaticProperties,
} from "tamagui";
import { FOCUS_RING } from "@/components/ui/pressable";
import { useTheme, useThemeColor } from "@/components/ui/theme-color";
import type { GetProps } from "tamagui";

type ButtonSize = "xs" | "sm" | "md" | "lg" | "xl";

const ButtonContext = createStyledContext({
  size: "md" as ButtonSize,
  intent: BUTTON_INTENT.PRIMARY as ButtonIntent,
  tone: LINK_TONE.QUIET as LinkTone,
});

/** No size step is 50; the default button stands this high. */
const DEFAULT_HEIGHT = 50;

/**
 * Each size's drawn height, rising with the name; below `$target`, a touch area
 * makes up the rest. Sticky action bars and footers carry `lg`.
 */
const MIN_HEIGHT = {
  xs: "$8",
  sm: "$9",
  md: DEFAULT_HEIGHT,
  lg: "$14",
  xl: "$16",
} as const satisfies Record<ButtonSize, string | number>;

const heightOf = (size: ButtonSize): number => {
  const height = MIN_HEIGHT[size];
  return typeof height === "number" ? height : getTokenValue(height, "size");
};

const touchSlop = (size: ButtonSize) => {
  const short = getTokenValue("$target", "size") - heightOf(size);
  return short > 0 ? { top: short / 2, bottom: short / 2 } : undefined;
};

const ICON_SIZE: Record<ButtonSize, IconSize> = {
  xs: "xs",
  sm: "sm",
  md: "md",
  lg: "md",
  xl: "lg",
};

/** The intent's fill as a theme token; with none, the frame is transparent. */
const fillOf = (intent: ButtonIntent): `$${ColorToken}` | "transparent" => {
  const { fill } = BUTTON_INTENT_COLORS[intent];
  return fill === null ? "transparent" : `$${fill}`;
};

/** The primary action glows; a ringed intent takes an inset ring and a lit edge. */
const useButtonShadow = (intent: ButtonIntent): string | undefined => {
  const { ring } = BUTTON_INTENT_COLORS[intent];
  const glow = useThemeColor("$accentGlow");
  const ringColor = useThemeColor(`$${ring ?? "hairline"}`);
  const highlight = useThemeColor("$highlight");
  if (ring) return `inset 0 0 0 1px ${ringColor}, inset 0 1px 0 ${highlight}`;
  if (intent === BUTTON_INTENT.PRIMARY) return `0 8px 20px ${glow}`;
  return undefined;
};

// --- ButtonFrame ---
// Tamagui resolves variants in JSX prop order: write `size` before `intent`
// so the link's 44pt floor wins over the size's height.

const ButtonFrame = styled(View, {
  name: "Button",
  context: ButtonContext,
  role: "button",
  // A View carrying a role is not yet an accessibility element.
  accessible: true,
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  gap: "$inline",
  borderRadius: "$control",
  borderWidth: 0,
  pressStyle: {
    opacity: 0.8,
  },
  focusStyle: FOCUS_RING,

  variants: {
    // minHeight, not height: the box is a floor that grows with a scaled or
    // wrapped label instead of clipping it.
    size: {
      // The inset is the button's own step, never a gap name.
      xs: { minHeight: MIN_HEIGHT.xs, paddingVertical: "$1", paddingHorizontal: "$3.5" },
      sm: { minHeight: MIN_HEIGHT.sm, paddingVertical: "$1", paddingHorizontal: "$4" },
      md: { minHeight: MIN_HEIGHT.md, paddingVertical: "$1", paddingHorizontal: "$5" },
      lg: { minHeight: MIN_HEIGHT.lg, paddingVertical: "$1", paddingHorizontal: "$6" },
      xl: { minHeight: MIN_HEIGHT.xl, paddingVertical: "$1", paddingHorizontal: "$7" },
    },
    // A glass fill's hairline ring is an inset shadow, not a stroke.
    intent: {
      // The accent fill shares the ring's hue, so its ring takes the label's ink.
      primary: {
        backgroundColor: fillOf(BUTTON_INTENT.PRIMARY),
        focusStyle: {
          ...FOCUS_RING,
          outlineColor: `$${BUTTON_INTENT_COLORS[BUTTON_INTENT.PRIMARY].ink}`,
        },
      },
      outline: { backgroundColor: fillOf(BUTTON_INTENT.OUTLINE) },
      // The text button: no fill, at the touch floor.
      link: {
        backgroundColor: fillOf(BUTTON_INTENT.LINK),
        minHeight: "$target",
        paddingHorizontal: "$inline",
      },
      destructive: { backgroundColor: fillOf(BUTTON_INTENT.DESTRUCTIVE) },
    },
    // Only a link reads its tone; the label takes its ink from `inkOf`.
    tone: {
      quiet: {},
      accent: {},
    },
    disabled: {
      true: { opacity: DISABLED_OPACITY },
    },
  } as const,

  defaultVariants: {
    size: "md",
    intent: BUTTON_INTENT.PRIMARY,
    tone: LINK_TONE.QUIET,
  },
});

// --- ButtonText ---
// The label's colour comes from `inkOf`, shared with the icon and spinner.

const ButtonTextFrame = styled(TamaguiText, {
  name: "ButtonText",
  context: ButtonContext,
  fontFamily: "$body",
  fontWeight: "600",
  ...(Platform.OS === PlatformType.ANDROID && {
    paddingEnd: "$inline",
    textBreakStrategy: "simple",
  }),

  variants: {
    intent: {
      primary: {},
      outline: {},
      link: {},
      destructive: {},
    },
    tone: {
      quiet: {},
      accent: {},
    },
    // The size variant carries no styles: ButtonText computes the label's
    // fontSize from the size context so the app text-scale can multiply it.
    size: {
      xs: {},
      sm: {},
      md: {},
      lg: {},
      xl: {},
    },
  } as const,

  defaultVariants: {
    intent: BUTTON_INTENT.PRIMARY,
    tone: LINK_TONE.QUIET,
    size: "md",
  },
});

// The public Button.Text: applies the app text-scale to the size variant's
// label font and keeps OS font scaling off (the app owns text size).
type ButtonTextProps = GetProps<typeof ButtonTextFrame>;

const ButtonText = React.forwardRef<React.ComponentRef<typeof ButtonTextFrame>, ButtonTextProps>(
  ({ fontSize, size, color, ...props }, ref) => {
    const ctx = ButtonContext.useStyledContext();
    const m = useTextScale();
    // The label's own size prop wins over the Button's size context.
    const sizeKey = typeof size === "string" ? size : ctx.size;
    return (
      <ButtonTextFrame
        ref={ref}
        {...props}
        color={color ?? `$${inkOf(ctx.intent, ctx.tone)}`}
        fontSize={buttonLabelFontSize(sizeKey, fontSize, m)}
        allowFontScaling={false}
      />
    );
  }
);
ButtonText.displayName = "ButtonText";

// --- ButtonIcon ---

type ButtonIconProps = {
  as: React.ComponentType<{ size?: number; color?: string }>;
  size?: number;
  color?: string;
};

const ButtonIcon: React.FC<ButtonIconProps> = ({
  as: IconComponent,
  size: sizeProp,
  color: colorProp,
}) => {
  const ctx = ButtonContext.useStyledContext();
  const theme = useTheme();

  const iconSize = sizeProp ?? ICON_SIZE[ctx.size ?? "md"];

  const resolvedColor = colorProp ?? theme[inkOf(ctx.intent, ctx.tone)].val;

  return <IconComponent size={resolveIconSize(iconSize)} color={resolvedColor} />;
};
ButtonIcon.displayName = "ButtonIcon";

// --- ButtonSpinner ---

const ButtonSpinner: React.FC<{ color?: string }> = ({ color }) => {
  const ctx = ButtonContext.useStyledContext();
  const theme = useTheme();

  const resolvedColor = color ?? theme[inkOf(ctx.intent, ctx.tone)].val;

  return <ActivityIndicator color={resolvedColor} />;
};
ButtonSpinner.displayName = "ButtonSpinner";

// --- ButtonGroup ---

type ButtonGroupProps = {
  children: React.ReactNode;
  space?: "xs" | "sm" | "md" | "lg" | "xl";
  flexDirection?: "row" | "column" | "row-reverse" | "column-reverse";
  isAttached?: boolean;
};

const GAP_MAP: Record<string, string> = {
  xs: "$1",
  sm: "$2",
  md: "$3",
  lg: "$4",
  xl: "$5",
};

const ButtonGroup = React.forwardRef<any, ButtonGroupProps>(
  ({ space = "md", flexDirection = "column", isAttached = false, children }, ref) => {
    const isRow = flexDirection === "row" || flexDirection === "row-reverse";
    const Stack = isRow ? XStack : YStack;

    return (
      <Stack
        ref={ref}
        flexDirection={flexDirection}
        gap={isAttached ? "$0" : (GAP_MAP[space] as any)}>
        {children}
      </Stack>
    );
  }
);
ButtonGroup.displayName = "ButtonGroup";

// --- Compound export ---

type ButtonFrameProps = GetProps<typeof ButtonFrame>;

const ButtonRoot = React.forwardRef<React.ComponentRef<typeof ButtonFrame>, ButtonFrameProps>(
  ({ hitSlop, accessibilityState, style, ...props }, ref) => {
    const shadow = useButtonShadow(props.intent ?? BUTTON_INTENT.PRIMARY);
    return (
      <ButtonFrame
        ref={ref}
        // A link's box is already the touch target, so it takes no slop.
        hitSlop={
          hitSlop ??
          (props.intent === BUTTON_INTENT.LINK ? undefined : touchSlop(props.size ?? "md"))
        }
        // The disabled variant only dims; the reader needs the state too.
        accessibilityState={{ ...accessibilityState, disabled: Boolean(props.disabled) }}
        {...props}
        style={shadow ? [{ boxShadow: shadow }, style] : style}
      />
    );
  }
);
ButtonRoot.displayName = "Button";

const Button = withStaticProperties(ButtonRoot, {
  Text: ButtonText,
  Icon: ButtonIcon,
  Spinner: ButtonSpinner,
  Group: ButtonGroup,
});

type ButtonProps = ButtonFrameProps;

export { Button, ButtonIcon, ButtonSpinner, ButtonGroup, BUTTON_INTENT, LINK_TONE };
export type { ButtonProps, ButtonIconProps, ButtonGroupProps, ButtonSize, ButtonIntent, LinkTone };

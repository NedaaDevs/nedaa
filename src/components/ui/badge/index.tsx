import React from "react";
import { Platform } from "react-native";
import {
  styled,
  XStack,
  Text as TamaguiText,
  createStyledContext,
  withStaticProperties,
} from "tamagui";
import { useTheme } from "@/components/ui/theme-color";
import type { GetProps } from "tamagui";
import { resolveIconSize, type IconSize } from "@/components/ui/icon";
import { PlatformType } from "@/enums/app";
import { BADGE_ACTION_COLORS, badgeToken, type BadgeAction } from "@/components/ui/badge/colors";
import { useTextScale } from "@/hooks/useTextScale";

type BadgeSize = "sm" | "md" | "lg";

const BadgeContext = createStyledContext({
  action: "muted" as BadgeAction,
  size: "md" as BadgeSize,
});

const ICON_SIZE: Record<BadgeSize, IconSize> = {
  sm: "2xs",
  md: "xs",
  lg: "sm",
};

// --- BadgeFrame ---
// A borderless tint pill.

const BadgeFrame = styled(XStack, {
  name: "Badge",
  context: BadgeContext,
  alignItems: "center",
  borderRadius: "$pill",
  borderWidth: 0,

  variants: {
    action: {
      error: { backgroundColor: badgeToken(BADGE_ACTION_COLORS.error.tint) },
      warning: { backgroundColor: badgeToken(BADGE_ACTION_COLORS.warning.tint) },
      success: { backgroundColor: badgeToken(BADGE_ACTION_COLORS.success.tint) },
      info: { backgroundColor: badgeToken(BADGE_ACTION_COLORS.info.tint) },
      muted: { backgroundColor: badgeToken(BADGE_ACTION_COLORS.muted.tint) },
    },
    size: {
      sm: { paddingHorizontal: "$1.5", paddingVertical: "$0.5" },
      md: { paddingHorizontal: "$2.5", paddingVertical: "$0.5" },
      lg: { paddingHorizontal: "$3", paddingVertical: "$1" },
    },
  } as const,

  defaultVariants: {
    action: "muted",
    size: "md",
  },
});

// --- BadgeText ---

const BadgeTextFrame = styled(TamaguiText, {
  name: "BadgeText",
  context: BadgeContext,
  fontFamily: "$body",
  fontWeight: "600",
  ...(Platform.OS === PlatformType.ANDROID && { paddingEnd: "$tight" }),

  variants: {
    action: {
      error: { color: badgeToken(BADGE_ACTION_COLORS.error.ink) },
      warning: { color: badgeToken(BADGE_ACTION_COLORS.warning.ink) },
      success: { color: badgeToken(BADGE_ACTION_COLORS.success.ink) },
      info: { color: badgeToken(BADGE_ACTION_COLORS.info.ink) },
      muted: { color: badgeToken(BADGE_ACTION_COLORS.muted.ink) },
    },
    // Sizes carry no styles: BadgeText computes the label's fontSize from the
    // size context so the app text-scale can multiply it.
    size: {
      sm: {},
      md: {},
      lg: {},
    },
  } as const,
});

// Label font size per Badge size variant; the app text-scale multiplies it.
const BADGE_FONT_SIZE: Record<string, number> = { sm: 12, md: 12, lg: 12 };

type BadgeTextProps = GetProps<typeof BadgeTextFrame>;

const BadgeText = React.forwardRef<React.ComponentRef<typeof BadgeTextFrame>, BadgeTextProps>(
  ({ fontSize, ...props }, ref) => {
    const ctx = BadgeContext.useStyledContext();
    const m = useTextScale();
    const base =
      typeof fontSize === "number" ? fontSize : (BADGE_FONT_SIZE[ctx.size ?? "md"] ?? 12);
    return <BadgeTextFrame ref={ref} {...props} fontSize={base * m} allowFontScaling={false} />;
  }
);
BadgeText.displayName = "BadgeText";

// --- BadgeIcon ---

type BadgeIconProps = {
  as: React.ComponentType<{ size?: number; color?: string }>;
  size?: number;
};

const BadgeIcon: React.FC<BadgeIconProps> = ({ as: IconComponent, size: sizeProp }) => {
  const ctx = BadgeContext.useStyledContext();
  const theme = useTheme();

  const iconSize = sizeProp ?? ICON_SIZE[ctx.size ?? "md"];
  const resolvedColor = theme[BADGE_ACTION_COLORS[ctx.action ?? "muted"].ink].val;

  return <IconComponent size={resolveIconSize(iconSize)} color={resolvedColor} />;
};
BadgeIcon.displayName = "BadgeIcon";

// --- Compound export ---

const Badge = withStaticProperties(BadgeFrame, {
  Text: BadgeText,
  Icon: BadgeIcon,
});

type BadgeProps = GetProps<typeof BadgeFrame>;

export { Badge, BadgeIcon };
export type { BadgeProps, BadgeIconProps };

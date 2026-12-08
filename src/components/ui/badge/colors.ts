import type { ColorToken } from "@/constants/Palette";

export type BadgeAction = "error" | "warning" | "success" | "info" | "muted";

/** Each badge's tint and the one ink its label and icon share. */
export const BADGE_ACTION_COLORS = {
  error: { tint: "dangerTint", ink: "danger" },
  warning: { tint: "warnTint", ink: "warn" },
  success: { tint: "successTint", ink: "success" },
  info: { tint: "accentTint", ink: "accentText" },
  muted: { tint: "quietTint", ink: "muted" },
} as const satisfies Record<BadgeAction, { tint: ColorToken; ink: ColorToken }>;

export const badgeToken = (key: ColorToken): `$${ColorToken}` => `$${key}`;

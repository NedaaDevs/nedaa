import type { ColorToken } from "@/constants/Palette";

export type BadgeAction = "error" | "warning" | "success" | "info" | "muted";

/** `warning` and `success` carry the 2.x text-grade amber and green. */
type BadgeKey = ColorToken | "warning" | "success" | "backgroundSuccess";

/** Each badge's tint and the one ink its label and icon share. */
export const BADGE_ACTION_COLORS = {
  error: { tint: "dangerTint", ink: "danger" },
  warning: { tint: "warnTint", ink: "warning" },
  success: { tint: "backgroundSuccess", ink: "success" },
  info: { tint: "accentTint", ink: "accentText" },
  muted: { tint: "quietTint", ink: "muted" },
} as const satisfies Record<BadgeAction, { tint: BadgeKey; ink: BadgeKey }>;

export const badgeToken = (key: BadgeKey): `$${BadgeKey}` => `$${key}`;

import { readFileSync } from "node:fs";
import { join } from "node:path";

import dark from "@nedaa/design-system/theme/dark.json";
import light from "@nedaa/design-system/theme/light.json";

import { REPO_ROOT } from "@/test-helpers/routeTree";

const COLORS_PATH = join(
  "android/app/src/main/java/dev/nedaa/android/widgets/prayer",
  "PrayerWidgetColors.kt"
);

/** Each SkyColors ink and the package key it copies. */
const INK = {
  fg: "color.ink",
  mutedSky: "color.ink-muted-on-sky",
  muted: "color.ink-muted",
  accent: "color.accent",
  accentText: "color.accent-text",
} as const;

/** Past prayers draw at 62% opacity: 0x9E of 0xFF. */
const PAST = { pastFg: "fg", pastMutedSky: "mutedSky", pastMuted: "muted" } as const;

const token = (theme: typeof light | typeof dark, key: string): string => {
  const value = (theme.semantic as Record<string, unknown>)[key];
  if (typeof value !== "string") throw new Error(`${key} is not a colour`);
  return value.replace("#", "").toUpperCase();
};

const source = readFileSync(join(REPO_ROOT, COLORS_PATH), "utf8");

/** The day and night ARGB literals of one SkyColors value. */
const pair = (name: string): { day: string; night: string } => {
  const match = new RegExp(
    `val ${name} = ColorProvider\\(day = Color\\(0x(\\w{8})\\), night = Color\\(0x(\\w{8})\\)\\)`
  ).exec(source);
  if (!match) throw new Error(`SkyColors.${name} not found`);
  return { day: match[1], night: match[2] };
};

describe("Android prayer widget colours", () => {
  it.each(Object.entries(INK))("%s copies %s in light and dark", (name, key) => {
    expect(pair(name)).toEqual({
      day: `FF${token(light, key)}`,
      night: `FF${token(dark, key)}`,
    });
  });

  it.each(Object.entries(PAST))("%s is %s at 62%", (name, base) => {
    const solid = pair(base);
    expect(pair(name)).toEqual({
      day: `9E${solid.day.slice(2)}`,
      night: `9E${solid.night.slice(2)}`,
    });
  });
});

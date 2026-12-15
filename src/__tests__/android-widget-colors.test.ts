import { readFileSync } from "node:fs";
import { join } from "node:path";

import dark from "@nedaa/design-system/theme/dark.json";
import light from "@nedaa/design-system/theme/light.json";

import { REPO_ROOT } from "@/test-helpers/routeTree";

const RES_PATH = "android/app/src/main/res";

const COLORS_PATH = join(
  "android/app/src/main/java/dev/nedaa/android/widgets/common",
  "SkyParts.kt"
);

/** Each SkyColors ink and the package key it copies. */
const INK = {
  fg: "color.ink",
  mutedSky: "color.ink-muted-on-sky",
  muted: "color.ink-muted",
  accent: "color.accent",
  accentText: "color.accent-text",
} as const;

/** Each faded colour, its solid base and its alpha. */
const FADED = [
  ["pastFg", "fg", "9E"],
  ["pastMutedSky", "mutedSky", "9E"],
  ["pastMuted", "muted", "9E"],
  ["track", "fg", "2E"],
] as const;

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

describe("Android widget sky colours", () => {
  it.each(Object.entries(INK))("%s copies %s in light and dark", (name, key) => {
    expect(pair(name)).toEqual({
      day: `FF${token(light, key)}`,
      night: `FF${token(dark, key)}`,
    });
  });

  it.each(FADED)("%s is %s at alpha %s", (name, base, alpha) => {
    const solid = pair(base);
    expect(pair(name)).toEqual({
      day: `${alpha}${solid.day.slice(2)}`,
      night: `${alpha}${solid.night.slice(2)}`,
    });
  });
});

/** Each colour resource of the shade card and the package key it copies. */
const RESOURCE_INK = {
  notification_prayer_lit: "color.accent-soft",
  notification_prayer_lit_text: "color.accent-text",
} as const;

/** Each corner radius in a drawable and the package key it copies. */
const RESOURCE_RADIUS = {
  notification_prayer_lit: "radius.control",
} as const;

/** The RGB of one colour resource in a values folder. */
const resourceColor = (folder: string, name: string): string => {
  const xml = readFileSync(join(REPO_ROOT, RES_PATH, folder, "colors.xml"), "utf8");
  const match = new RegExp(`<color name="${name}">#(\\w{6})</color>`).exec(xml);
  if (!match) throw new Error(`${folder}/${name} not found`);
  return match[1].toUpperCase();
};

describe("Android widget colour resources", () => {
  it.each(Object.entries(RESOURCE_INK))("%s copies %s in light and dark", (name, key) => {
    expect({
      day: resourceColor("values", name),
      night: resourceColor("values-night", name),
    }).toEqual({
      day: token(light, key),
      night: token(dark, key),
    });
  });

  it.each(Object.entries(RESOURCE_RADIUS))("%s's corners copy %s", (name, key) => {
    const xml = readFileSync(join(REPO_ROOT, RES_PATH, "drawable", `${name}.xml`), "utf8");
    const radius = /android:radius="(\d+)dp"/.exec(xml)?.[1];
    expect(`${radius}px`).toEqual((light.semantic as Record<string, unknown>)[key]);
  });
});

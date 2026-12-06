import config from "../../../../tamagui.config";
import { BADGE_ACTION_COLORS, type BadgeAction } from "@/components/ui/badge/colors";
import {
  BUTTON_INTENT_COLORS,
  DISABLED_OPACITY,
  LINK_TONE_INK,
} from "@/components/ui/button/intents";
import { HOLD_SWEEP_OPACITY, HOLD_TO_CONFIRM_COLORS } from "@/components/ui/hold-to-confirm/colors";
import { UMRAH_COUNT_COLORS } from "@/components/umrah/countColors";
import { LEGACY_THEME_KEYS, NEDAA_DARK, NEDAA_LIGHT } from "@/constants/Palette";
import { contrast, over, TEXT_AA } from "@/test-helpers/contrast";

const PALETTES = { light: NEDAA_LIGHT, dark: NEDAA_DARK } as const;
const THEMES = Object.keys(PALETTES) as (keyof typeof PALETTES)[];

const themeOf = (name: keyof typeof PALETTES) =>
  config.themes[name] as unknown as Record<string, { val: string }>;

/** A key's colour flattened over the screen ground, as the eye sees it. */
const onGround = (name: keyof typeof PALETTES, key: string) => {
  const theme = themeOf(name);
  return over(theme[key].val, theme.bg.val);
};

/** The label against its fill; with no fill, against the ground. */
const labelContrast = (
  name: keyof typeof PALETTES,
  { fill, ink }: { fill: string | null; ink: string }
) => {
  const ground = fill ? onGround(name, fill) : themeOf(name).bg.val;
  return contrast(over(themeOf(name)[ink].val, ground), ground);
};

/** The label against its fill once a full hold has swept over it. */
const sweptContrast = (
  name: keyof typeof PALETTES,
  { fill, ink, sweep }: { fill: string; ink: string; sweep: string }
) => {
  const theme = themeOf(name);
  const alpha = Math.round(HOLD_SWEEP_OPACITY * 255)
    .toString(16)
    .padStart(2, "0");
  return contrast(theme[ink].val, over(`${theme[sweep].val}${alpha}`, onGround(name, fill)));
};

describe("ink on a filled control", () => {
  describe.each(THEMES)("%s theme", (name) => {
    it.each(Object.entries(BUTTON_INTENT_COLORS))(
      "the %s button's label reads at AA",
      (_intent, colors) => {
        expect(labelContrast(name, colors)).toBeGreaterThanOrEqual(TEXT_AA);
      }
    );

    it("HoldToConfirm's label reads at AA on its danger fill", () => {
      expect(labelContrast(name, HOLD_TO_CONFIRM_COLORS)).toBeGreaterThanOrEqual(TEXT_AA);
    });

    it("HoldToConfirm's label still reads at AA once the hold has swept", () => {
      expect(sweptContrast(name, HOLD_TO_CONFIRM_COLORS)).toBeGreaterThanOrEqual(TEXT_AA);
    });

    it("the Umrah count button's label reads at AA, before and after the sweep", () => {
      expect(labelContrast(name, UMRAH_COUNT_COLORS)).toBeGreaterThanOrEqual(TEXT_AA);
      expect(sweptContrast(name, UMRAH_COUNT_COLORS)).toBeGreaterThanOrEqual(TEXT_AA);
    });

    it.each(["bg", "backgroundSuccess"])("$success reads at AA as text on $%s", (ground) => {
      expect(labelContrast(name, { fill: ground, ink: "success" })).toBeGreaterThanOrEqual(TEXT_AA);
    });

    it("$warning reads at AA as text on the ground", () => {
      expect(labelContrast(name, { fill: null, ink: "warning" })).toBeGreaterThanOrEqual(TEXT_AA);
    });
  });
});

describe("link ink on the surfaces a link sits on", () => {
  // The screen, a glass card over it, and a sheet over it.
  const SURFACES = ["bg", "surfaceGlass", "raised"] as const;
  const cases = Object.entries(LINK_TONE_INK).flatMap(([tone, ink]) =>
    SURFACES.map((surface) => [tone, surface, ink] as const)
  );

  describe.each(THEMES)("%s theme", (name) => {
    it.each(cases)("the %s link reads at AA on %s", (_tone, surface, ink) => {
      const ground = onGround(name, surface);
      expect(contrast(themeOf(name)[ink].val, ground)).toBeGreaterThanOrEqual(TEXT_AA);
    });

    // A disabled link dims; the change in lightness alone reads at 3:1.
    it.each(SURFACES)("a disabled quiet link stands apart from a resting one on %s", (surface) => {
      const ground = onGround(name, surface);
      const resting = themeOf(name)[LINK_TONE_INK.quiet].val;
      const alpha = Math.round(DISABLED_OPACITY * 255)
        .toString(16)
        .padStart(2, "0");
      expect(contrast(resting, over(`${resting}${alpha}`, ground))).toBeGreaterThanOrEqual(3);
    });
  });
});

describe("badge ink on its tint", () => {
  // A tint is translucent, so it reads over the ground it sits on.
  const GROUNDS = ["bg", "raised"] as const;

  const badgeContrast = (name: keyof typeof PALETTES, action: BadgeAction, ground: string) => {
    const theme = themeOf(name);
    const { tint, ink } = BADGE_ACTION_COLORS[action];
    return contrast(theme[ink].val, over(theme[tint].val, onGround(name, ground)));
  };

  describe.each(THEMES)("%s theme", (name) => {
    const cases = (Object.keys(BADGE_ACTION_COLORS) as BadgeAction[]).flatMap((action) =>
      GROUNDS.map((ground) => [action, ground] as const)
    );

    it.each(cases)("the %s badge reads at AA on %s", (action, ground) => {
      expect(badgeContrast(name, action, ground)).toBeGreaterThanOrEqual(TEXT_AA);
    });
  });
});

describe("legacy theme keys", () => {
  // A 2.x key answers with the V3 value that replaced it, in both themes.
  describe.each(THEMES)("%s theme", (name) => {
    it.each(Object.entries(LEGACY_THEME_KEYS))("$%s is the palette's $%s", (key, token) => {
      expect(themeOf(name)[key].val).toBe(PALETTES[name][token].hex);
    });
  });

  // The ink a 2.x screen sets on an accent fill must read on it.
  it.each(THEMES)("$typographyContrast reads on $accentPrimary in %s", (name) => {
    expect(
      labelContrast(name, { fill: "accentPrimary", ink: "typographyContrast" })
    ).toBeGreaterThanOrEqual(TEXT_AA);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { RINGING_GROUND_SHAPE } from "@/constants/AlarmRinging";
import { NATIVE_SCHEME } from "@/constants/Appearance";
import * as Palette from "@/constants/Palette";
import { PHASE } from "@/constants/Phase";
import { AppMode } from "@/enums/app";
import { isDarkMode } from "@/utils/appearance";

const FIXTURES = join(__dirname, "..", "..", "..", "modules", "expo-alarm", "fixtures");

const table = (name: string): string[][] =>
  readFileSync(join(FIXTURES, name), "utf8")
    .split("\n")
    .slice(1)
    .filter((line) => line.length > 0)
    .map((line) => line.split("\t"));

const GROUND_PREFIX = "ground.";
const NONE = "-";
const YES = "yes";

type GroundPart = keyof (typeof Palette.RINGING_GROUND)[Palette.Brightness];
type GlowPart = keyof typeof RINGING_GROUND_SHAPE.GLOW;

const TOKENS = {
  [Palette.BRIGHTNESS.LIGHT]: Palette.NEDAA_LIGHT,
  [Palette.BRIGHTNESS.DARK]: Palette.NEDAA_DARK,
} as const;

const rows = table("overlay-palette.tsv");
const groundRows = rows.filter(([, , token]) => token.startsWith(GROUND_PREFIX));

describe("overlay-palette.tsv", () => {
  it.each(rows.filter(([, , token]) => !token.startsWith(GROUND_PREFIX)))(
    "the %s overlay's %s is the app's %s",
    (brightness, _role, token, hex) => {
      const tokens = TOKENS[brightness as Palette.Brightness] as Record<
        string,
        Palette.PaletteEntry
      >;
      expect(tokens[token]?.hex.toUpperCase()).toBe(hex.toUpperCase());
    }
  );

  it("grounds the light overlay on the app's light background", () => {
    const base = groundRows.find(([b, , token]) => b === "light" && token === "ground.base");
    expect(base?.[3]).toBe(Palette.NEDAA_LIGHT.bg.hex);
  });

  it.each(groundRows)("the %s overlay's %s is the ringing %s", (brightness, _role, token, hex) => {
    const part = token.slice(GROUND_PREFIX.length) as GroundPart;
    const ground = Palette.RINGING_GROUND[brightness as Palette.Brightness];
    expect(ground[part].hex.toUpperCase()).toBe(hex.toUpperCase());
  });
});

describe("ringing-ground.tsv", () => {
  const shapeRows = table("ringing-ground.tsv");

  it.each(shapeRows)("the ground's %s is %s", (name, value) => {
    const shown =
      name === "WASH_DEPTH"
        ? RINGING_GROUND_SHAPE.WASH_DEPTH
        : RINGING_GROUND_SHAPE.GLOW[name as GlowPart];
    expect(shown).toBe(Number(value));
  });
});

describe("overlay-look.tsv", () => {
  const PHASE_OF: Record<string, (typeof PHASE)[keyof typeof PHASE] | undefined> = {
    light: PHASE.DAY,
    dark: PHASE.NIGHT,
    [NONE]: undefined,
  };

  it.each(table("overlay-look.tsv"))(
    "%s with a %s phone in a %s phase draws dark: %s",
    (mode, phone, phase, dark) => {
      const scheme = phone === "dark" ? NATIVE_SCHEME.DARK : NATIVE_SCHEME.LIGHT;
      expect(isDarkMode(mode as AppMode, scheme, PHASE_OF[phase])).toBe(dark === YES);
    }
  );

  it("covers every app mode", () => {
    const modes = new Set(table("overlay-look.tsv").map(([mode]) => mode));
    expect([...modes].sort()).toEqual(Object.values(AppMode).sort());
  });
});

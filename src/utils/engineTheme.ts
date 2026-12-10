import type { Theme } from "@quran.ws/qvp-react-native";

import { isDarkPaper, ORNAMENT_INKS } from "@/constants/Quran";
import { OrnamentSlot, QuranTheme, type QuranThemeType } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";

export const NIGHT_PAPER = "#14171C";
const NIGHT_INK = "#E8E0D4";

// Paper and body ink per light page colour.
const LIGHT_PAGES: Record<PageTone, { paper: string; ink: string }> = {
  [PageTone.NEDAA]: { paper: "#F5F7FA", ink: "#1C1C1C" },
  [PageTone.WHITE]: { paper: "#FFFFFF", ink: "#1A1A1A" },
  [PageTone.SEPIA]: { paper: "#F3F0E9", ink: "#2C1810" },
};

export type EngineLook = { tone: PageTone; scheme: EngineScheme };

export type EngineThemeColors = {
  paperColor: string;
  defaultInk: string;
  ornamentInk: string;
  theme: Theme;
};

// The ornaments take today's gold: the sepia art's ink on light papers, the
// dark art's ink on Night. The ayah-mark ink stands in when a dress is refused.
export const engineThemeFor = ({
  tone,
  scheme,
}: {
  tone: PageTone;
  scheme: EngineScheme;
}): EngineThemeColors => {
  const dark = scheme === EngineScheme.DARK;
  const paperColor = dark ? NIGHT_PAPER : LIGHT_PAGES[tone].paper;
  const defaultInk = dark ? NIGHT_INK : LIGHT_PAGES[tone].ink;
  const ornamentInk = ORNAMENT_INKS[dark ? OrnamentSlot.DARK : OrnamentSlot.SEPIA];
  return {
    paperColor,
    defaultInk,
    ornamentInk,
    theme: { ayahMark: ornamentInk, numeral: defaultInk },
  };
};

// Today's reader theme closest to an engine page, for the page-holder art.
export const legacyThemeFor = ({ tone, scheme }: EngineLook): QuranThemeType => {
  if (scheme === EngineScheme.DARK) return QuranTheme.NEDAA_DARK;
  if (tone === PageTone.NEDAA) return QuranTheme.NEDAA_LIGHT;
  if (tone === PageTone.WHITE) return QuranTheme.LIGHT;
  return QuranTheme.SEPIA;
};

// The engine page colour closest to today's reader theme.
export const engineLookFor = (legacy: QuranThemeType): EngineLook => {
  if (isDarkPaper(legacy)) return { tone: PageTone.NEDAA, scheme: EngineScheme.DARK };
  if (legacy === QuranTheme.LIGHT) return { tone: PageTone.WHITE, scheme: EngineScheme.LIGHT };
  if (legacy === QuranTheme.SEPIA) return { tone: PageTone.SEPIA, scheme: EngineScheme.LIGHT };
  return { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT };
};

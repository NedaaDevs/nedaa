import type { Theme } from "@quran.ws/qvp-react-native";

import { isDarkPaper, ORNAMENT_INKS, QURAN_THEME_COLORS } from "@/constants/Quran";
import { OrnamentSlot, QuranTheme, type QuranThemeType } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";

export const NIGHT_PAPER = QURAN_THEME_COLORS[QuranTheme.NEDAA_DARK].background;
const NIGHT_INK = "#E8E0D4";

// Body ink per light page colour; the paper is the reader theme's background.
const LIGHT_INKS: Record<PageTone, string> = {
  [PageTone.NEDAA]: "#1C1C1C",
  [PageTone.WHITE]: "#1A1A1A",
  [PageTone.SEPIA]: "#2C1810",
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
  paper = legacyThemeFor({ tone, scheme }),
}: EngineLook & { paper?: QuranThemeType }): EngineThemeColors => {
  const dark = scheme === EngineScheme.DARK;
  const paperColor = QURAN_THEME_COLORS[paper].background;
  const defaultInk = dark ? NIGHT_INK : LIGHT_INKS[tone];
  const ornamentInk = ORNAMENT_INKS[dark ? OrnamentSlot.DARK : OrnamentSlot.SEPIA];
  return {
    paperColor,
    defaultInk,
    ornamentInk,
    theme: { ayahMark: ornamentInk, ayahNumber: defaultInk },
  };
};

const legacyThemeByTone: Record<PageTone, QuranThemeType> = {
  [PageTone.NEDAA]: QuranTheme.NEDAA_LIGHT,
  [PageTone.WHITE]: QuranTheme.LIGHT,
  [PageTone.SEPIA]: QuranTheme.SEPIA,
};

// Today's light reader theme for a page colour.
export const legacyThemeForTone = (tone: PageTone): QuranThemeType => legacyThemeByTone[tone];

// Today's reader theme closest to an engine page, for the page-holder art.
export const legacyThemeFor = ({ tone, scheme }: EngineLook): QuranThemeType => {
  if (scheme === EngineScheme.DARK) return QuranTheme.NEDAA_DARK;
  return legacyThemeForTone(tone);
};

// The engine page colour closest to today's reader theme.
export const engineLookFor = (legacy: QuranThemeType): EngineLook => {
  if (isDarkPaper(legacy)) return { tone: PageTone.NEDAA, scheme: EngineScheme.DARK };
  if (legacy === QuranTheme.LIGHT) return { tone: PageTone.WHITE, scheme: EngineScheme.LIGHT };
  if (legacy === QuranTheme.SEPIA) return { tone: PageTone.SEPIA, scheme: EngineScheme.LIGHT };
  return { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT };
};

// The engine colours for a reader theme, on that theme's own paper.
export const engineColorsFor = (theme: QuranThemeType): EngineThemeColors =>
  engineThemeFor({ ...engineLookFor(theme), paper: theme });

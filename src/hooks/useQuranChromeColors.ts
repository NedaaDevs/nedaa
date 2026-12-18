import type { Brightness } from "@/constants/Palette";
import { getBrightnessTheme, useTheme } from "@/components/ui/theme-color";

// Quran chrome defaults to the app theme.
// Values are typed as hex strings: these colors flow into BOTH Tamagui props
// (whose color type accepts `#${string}` but not bare `string`) and RN
// consumers like lucide icons / ActivityIndicator (which need a real color
// string). A resolved theme value (`.val`) satisfies both at runtime.
type ThemeColor = `#${string}`;

export type QuranChromeColors = {
  accent: ThemeColor;
  /** Text and marks drawn on an `accent` fill. */
  onAccent: ThemeColor;
  accentWarning: ThemeColor;
  background: ThemeColor;
  cardBackground: ThemeColor;
  cardBorder: ThemeColor;
  text: ThemeColor;
  subtleText: ThemeColor;
  progressTrack: ThemeColor;
};

export const useQuranChromeColors = (brightness?: Brightness): QuranChromeColors => {
  const activeTheme = useTheme();
  const theme = brightness ? getBrightnessTheme(brightness) : activeTheme;
  return {
    accent: theme.accent.val as ThemeColor,
    onAccent: theme.bg.val as ThemeColor,
    accentWarning: theme.warning.val as ThemeColor,
    background: theme.bg.val as ThemeColor,
    cardBackground: theme.raised.val as ThemeColor,
    cardBorder: theme.hairline.val as ThemeColor,
    text: theme.fg.val as ThemeColor,
    subtleText: theme.muted.val as ThemeColor,
    progressTrack: theme.quietTint.val as ThemeColor,
  };
};

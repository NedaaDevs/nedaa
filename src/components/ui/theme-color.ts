import { getThemes, useTheme as useTamaguiTheme, useThemeName } from "tamagui";

import { BRIGHTNESS, type Brightness } from "@/constants/Palette";
import { AppMode } from "@/enums/app";

/** A `$key` names a theme value; anything else is already a colour. */
export const resolveThemeColor = (
  color: string,
  themeValue: (key: string) => string | undefined
): string => (color.startsWith("$") ? (themeValue(color.slice(1)) ?? color) : color);

/** The theme's values, read again on every theme change. */
export const useTheme = () => {
  // Reading a value does not re-render on a theme change; the theme name does.
  useThemeName();
  return useTamaguiTheme();
};

export const getBrightnessTheme = (brightness: Brightness) => getThemes()[brightness];

/** For props that reach a native view or an SVG, which take no theme tokens. */
export const useThemeColor = (color: string): string => {
  const theme = useTheme();
  return resolveThemeColor(color, (key) => theme[key]?.val);
};

/** True while the resolved theme is dark, Adaptive's evening phases included. */
export const useIsDarkTheme = (): boolean => useThemeName() === AppMode.DARK;

/** The resolved theme's brightness, the key of every per-theme table. */
export const useBrightness = (): Brightness =>
  useIsDarkTheme() ? BRIGHTNESS.DARK : BRIGHTNESS.LIGHT;

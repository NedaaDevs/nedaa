import { useContext, useEffect, type ContextType } from "react";
import { Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { NavigationContext } from "expo-router/react-navigation";

import { useBrightness } from "@/components/ui/theme-color";
import { BRIGHTNESS, type Brightness } from "@/constants/Palette";
import { PlatformType } from "@/enums/app";

type Navigation = NonNullable<ContextType<typeof NavigationContext>>;

/** Light content on the dark theme, dark content on the light one. */
export const useThemeStatusBarStyle = (): Brightness =>
  useBrightness() === BRIGHTNESS.DARK ? BRIGHTNESS.LIGHT : BRIGHTNESS.DARK;

// The status bar options are read from routes of a native stack only.
const nearestStack = (navigation: Navigation): Navigation | undefined => {
  let nav: Navigation | undefined = navigation;
  while (nav && nav.getState()?.type !== "stack") nav = nav.getParent();
  return nav;
};

type Props = {
  /** The colour of the bar's content. */
  style: Brightness;
  hidden?: boolean;
};

// iOS reads the bar from screen options while focused; a blur restores the
// theme's bar, since tabs share one route. <StatusBar> serves Android + Modal.
export const ScreenStatusBar = ({ style, hidden = false }: Props) => {
  const navigation = useContext(NavigationContext);
  const themeStyle = useThemeStatusBarStyle();

  useEffect(() => {
    if (Platform.OS !== PlatformType.IOS || !navigation) return;
    const stack = nearestStack(navigation);
    if (!stack) return;
    const apply = () =>
      stack.setOptions({
        statusBarStyle: style,
        statusBarHidden: hidden,
        statusBarAnimation: "fade",
      });
    const reset = () => stack.setOptions({ statusBarStyle: themeStyle, statusBarHidden: false });
    if (navigation.isFocused()) apply();
    else reset();
    const offFocus = navigation.addListener("focus", apply);
    const offBlur = navigation.addListener("blur", reset);
    return () => {
      offFocus();
      offBlur();
      reset();
    };
  }, [navigation, style, hidden, themeStyle]);

  return <StatusBar animated hidden={hidden} style={style} />;
};

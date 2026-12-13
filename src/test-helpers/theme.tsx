import type { ReactElement, ReactNode } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { render } from "@testing-library/react-native";
import { TamaguiProvider } from "tamagui";

import config from "../../tamagui.config";
import { RTLContext } from "@/contexts/RTLContext";
import { AppMode } from "@/enums/app";

/** The app root's providers: a theme (light unless given), one direction, gesture root. */
export const ThemeProvider = ({
  children,
  isRTL = false,
  theme = AppMode.LIGHT,
}: {
  children: ReactNode;
  isRTL?: boolean;
  theme?: AppMode;
}) => (
  <TamaguiProvider config={config} defaultTheme={theme}>
    <RTLContext value={{ isRTL, direction: isRTL ? "rtl" : "ltr" }}>
      <GestureHandlerRootView>{children}</GestureHandlerRootView>
    </RTLContext>
  </TamaguiProvider>
);

export const renderWithTheme = (
  ui: ReactElement,
  { isRTL = false, theme = AppMode.LIGHT }: { isRTL?: boolean; theme?: AppMode } = {}
) =>
  render(ui, {
    wrapper: ({ children }) => (
      <ThemeProvider isRTL={isRTL} theme={theme}>
        {children}
      </ThemeProvider>
    ),
  });

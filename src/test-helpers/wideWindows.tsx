import type { ReactNode } from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { FoldProvider } from "@/hooks/useFold";
import { division } from "@/test-helpers/reservedRegionsMock";
import { ThemeProvider } from "@/test-helpers/theme";
import { FOLD, PHONE, WINDOWS } from "@/test-helpers/window";

/** The Duo's inner screen on its side: two panes. */
export const TURNED_DUO = { width: FOLD.height, height: FOLD.width } as const;

/** Expanded windows that hold two panes. */
export const TWO_PANE_WINDOWS = [
  { name: "the turned Duo", ...TURNED_DUO },
  { name: "a large tablet", ...WINDOWS.tabletLarge },
];

/** A compact window, and an expanded one too narrow for two panes. */
export const ONE_PANE_WINDOWS = [
  { name: "a phone", ...PHONE },
  { name: "the upright Duo", ...FOLD },
];

/** The turned Duo's fold, half open. */
export const DUO_FOLD = division({ x: 455.5, y: 0, width: 40, height: TURNED_DUO.height });

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

/** The app's theme over its fold reader; needs the reserved-regions mock. */
export const FoldingTheme = ({ children }: { children: ReactNode }) => (
  <ThemeProvider>
    {/* A test's router brings its own insets, under this wrapper. */}
    <SafeAreaInsetsContext value={NO_INSETS}>
      <FoldProvider>{children}</FoldProvider>
    </SafeAreaInsetsContext>
  </ThemeProvider>
);

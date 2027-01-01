import { use, type ComponentProps, type ReactElement } from "react";
import { Platform, StyleSheet, View } from "react-native";
import type { Stack } from "expo-router";
import type { Tabs } from "expo-router/js-tabs";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { PaneRoute } from "@/components/navigation/PaneRoute";
import { StatusBarOwner } from "@/components/ui/screen-status-bar";
import { useThemeColor } from "@/components/ui/theme-color";
import { ALARM_SCREEN_PATH } from "@/constants/Alarm";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { PRESENTATION } from "@/constants/Navigation";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { TASK_TRIAL_PATH } from "@/constants/WakeTaskShell";
import { useRTL } from "@/contexts/RTLContext";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { PlatformType } from "@/enums/app";
import { useShownQuranTheme } from "@/hooks/useResolvedQuranTheme";
import { useReaderStatusBarHides } from "@/hooks/useReaderStatusBarHides";
import { useSteadyTopInsets } from "@/hooks/useSteadyTopInsets";
import { useQuranStore } from "@/stores/quran";
import { isSkyRoute, sidePadding } from "@/utils/safeArea";

const SCREEN_TOP_EDGE_ID = "screen-top-edge";

/** The test id of the edge around the screen the navigator names `route`. */
export const screenTopEdgeId = (route: string): string => `${route}-${SCREEN_TOP_EDGE_ID}`;

type EdgeProps = {
  /** The screen's name, as `BACK_DESTINATION` spells it. */
  route: string;
  /** The screen draws under the status bar and pads its own top. */
  open: boolean;
  /** Its ground runs to the window's sides, and it pads its own content there. */
  fills?: boolean;
  /** What shows behind the status bar; the app's background if not given. */
  band?: string;
  children: ReactElement;
};

// The same elements in every state, so opening or padding never remounts the
// screen. A padded screen is clipped to its room: what it keeps off its side,
// such as a closed drawer, stays out of the inset.
const TopEdge = ({ route, open, fills = false, band, children }: EdgeProps) => {
  const { top, left, right } = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const sides = sidePadding({ left, right }, isRTL);
  // The tabs give their screens this room with the side tabs' own in it.
  const room = use(SideTabsRoomContext) ?? sides;
  const background = useThemeColor("$background");
  return (
    <View
      testID={screenTopEdgeId(route)}
      style={
        fills
          ? styles.fill
          : [
              styles.fill,
              sides,
              { paddingTop: open ? 0 : top, backgroundColor: band ?? background },
            ]
      }>
      <SideTabsRoomContext value={fills ? room : null}>
        <UnderStatusBarContext value={open ? top : null}>
          <View style={fills ? styles.fill : styles.clip}>{children}</View>
        </UnderStatusBarContext>
      </SideTabsRoomContext>
    </View>
  );
};

// Android's reader is full-bleed while its status bar can hide; otherwise, as on
// iOS, the edge pads the inset. Either way the reader and its edge read a top
// that stays as the status bar hides, so no page moves.
export const ReaderTopEdge = ({ children }: { children: ReactElement }) => {
  const readerActive = useQuranStore((s) => s.readerActive);
  const shownTheme = useShownQuranTheme();
  const insets = useSteadyTopInsets();
  const barHides = useReaderStatusBarHides();
  return (
    <SafeAreaInsetsContext value={insets}>
      <TopEdge
        route={BACK_DESTINATION.QURAN.route}
        open={readerActive && barHides && Platform.OS === PlatformType.ANDROID}
        band={readerActive ? QURAN_THEME_COLORS[shownTheme].background : undefined}>
        {children}
      </TopEdge>
    </SafeAreaInsetsContext>
  );
};

type RootScreenLayout = NonNullable<ComponentProps<typeof Stack>["screenLayout"]>;
type TabScreenLayout = NonNullable<ComponentProps<typeof Tabs>["screenLayout"]>;

// Filled by route: the presentation these declare can miss the edge on a phone.
const RINGING_ROUTES: ReadonlySet<string> = new Set(
  [...Object.values(ALARM_SCREEN_PATH), TASK_TRIAL_PATH].map((path) => path.slice(1))
);

/** The root stack's screens; the tabs pad each tab themselves. */
export const rootScreenLayout: RootScreenLayout = ({ route, navigation, options, children }) => {
  const ownGround =
    isSkyRoute(route.name) ||
    RINGING_ROUTES.has(route.name) ||
    options.presentation === PRESENTATION.FULL_SCREEN_MODAL;
  return (
    <StatusBarOwner navigation={navigation}>
      {route.name === TAB_GROUP ? (
        children
      ) : (
        <TopEdge route={route.name} fills={ownGround} open={ownGround}>
          <PaneRoute route={route}>{children}</PaneRoute>
        </TopEdge>
      )}
    </StatusBarOwner>
  );
};

export const tabScreenLayout: TabScreenLayout = ({ route, children }) => {
  const name = `${TAB_GROUP}/${route.name}`;
  return name === BACK_DESTINATION.QURAN.route ? (
    <ReaderTopEdge>{children}</ReaderTopEdge>
  ) : (
    <TopEdge route={name} fills={isSkyRoute(name)} open={isSkyRoute(name)}>
      {children}
    </TopEdge>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clip: { flex: 1, overflow: "hidden" },
});

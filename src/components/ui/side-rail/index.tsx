import {
  Children,
  createContext,
  use,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { router, type Href } from "expo-router";
import { BottomTabBarHeightContext } from "expo-router/js-tabs";
import { useNavigationState } from "expo-router/react-navigation";
import { useVerticalBarEdgeIOS, type VerticalBarEdgeIOS } from "expo-status-bar";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";

import { TabBar, TabBarItem } from "@/components/ui/tab-bar-item";
import { tabIcon } from "@/components/ui/tab-bar-item/tabIcon";
import { useThemeColor } from "@/components/ui/theme-color";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { FOLD_AXIS, FOLD_STATE } from "@/constants/Fold";
import { PANES } from "@/constants/Panes";
import { PaneWidthContext } from "@/contexts/PaneWidthContext";
import { useRTL } from "@/contexts/RTLContext";
import { OpeningTab, PlatformType, type OpeningTabValue } from "@/enums/app";
import { useBarTabs } from "@/hooks/useBarTabs";
import { useFold } from "@/hooks/useFold";
import { useHaptic } from "@/hooks/useHaptic";
import { useScreenLive } from "@/hooks/useScreenLive";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { useTextScale } from "@/hooks/useTextScale";
import { useToastFloorStore } from "@/stores/toastFloor";
import { paneLayout, type PaneRoom } from "@/utils/paneLayout";
import { tabBarEdgeGap } from "@/utils/safeArea";

/** Where the tabs show: bar, rail, Apple's side column, or nowhere. */
export const TAB_PLACE = { BAR: "bar", RAIL: "rail", COLUMN: "column", NONE: "none" } as const;

/** The side of the frame the tabs stand on, in reading order. */
export const TAB_EDGE = { START: "start", END: "end" } as const;
export type TabEdge = (typeof TAB_EDGE)[keyof typeof TAB_EDGE];

export type TabPlacement =
  | { place: typeof TAB_PLACE.BAR }
  | { place: typeof TAB_PLACE.NONE }
  | { place: typeof TAB_PLACE.RAIL; edge: typeof TAB_EDGE.START }
  | { place: typeof TAB_PLACE.COLUMN; edge: TabEdge };

/** Apple's names for its vertical bar's side, in the app's direction. */
export const APPLE_EDGE = {
  LEADING: "leading",
  TRAILING: "trailing",
} as const satisfies Record<string, VerticalBarEdgeIOS>;

export const SIDE_RAIL_PART = {
  /** The rail beside the content on a wide window. */
  RAIL: "side-rail",
  /** The tabs inside Apple's side column on the iPhone Duo. */
  COLUMN: "side-rail-column",
  /** One tab's square in the rail or the column. */
  TAB: "side-rail-tab",
  /** The bar over a page and its list where the rail does not fit. */
  BAR: "side-rail-page-bar",
} as const;

/** The mini player's place at the foot of the page pane beside a rail. */
export const RAIL_PLAYER_ID = "side-rail-player";

/** Where each bar tab lives. */
export const TAB_HREF = {
  [OpeningTab.HOME]: BACK_DESTINATION.HOME.href,
  [OpeningTab.QURAN]: BACK_DESTINATION.QURAN.href,
  [OpeningTab.ATHKAR]: BACK_DESTINATION.ATHKAR.href,
  [OpeningTab.TOOLS]: BACK_DESTINATION.TOOLS.href,
} as const satisfies Record<OpeningTabValue, Href>;

/** The rail's width, about 80. */
export const railWidth = (): number => getTokenValue("$20", "size");

const BAR: TabPlacement = { place: TAB_PLACE.BAR };
const NONE: TabPlacement = { place: TAB_PLACE.NONE };
const RAIL: TabPlacement = { place: TAB_PLACE.RAIL, edge: TAB_EDGE.START };

type TabRoom = PaneRoom & {
  /** The side Apple reports for its vertical bar; null where it reports none. */
  verticalBarEdge: VerticalBarEdgeIOS | null;
  /** The Quran tab is full screen. */
  quran: boolean;
};

// Side tabs stand in the frame and take a rail's room, so a vertical hinge
// keeps the bar and the panes keep the hinge.
export const tabPlacement = ({ quran, verticalBarEdge, ...room }: TabRoom): TabPlacement => {
  if (quran) return NONE;
  if (room.fold?.axis === FOLD_AXIS.VERTICAL) return BAR;
  if (verticalBarEdge !== null) {
    const edge = verticalBarEdge === APPLE_EDGE.LEADING ? TAB_EDGE.START : TAB_EDGE.END;
    return { place: TAB_PLACE.COLUMN, edge };
  }
  const beside = paneLayout({ ...room, width: room.width - railWidth() });
  return beside.panes === PANES.TWO ? RAIL : BAR;
};

/** True where the tabs stand down a side of the frame. */
export const besideTabs = (placement: TabPlacement): boolean =>
  placement.place === TAB_PLACE.RAIL || placement.place === TAB_PLACE.COLUMN;

/** True where the side tabs stand at the frame's end, after the content. */
export const tabsAtEnd = (placement: TabPlacement): boolean =>
  placement.place === TAB_PLACE.COLUMN && placement.edge === TAB_EDGE.END;

/** The gap under the floating bar, or under the player beside side tabs. */
export const useTabBarEdgeGap = (): number => {
  const insets = useSafeAreaInsets();
  return tabBarEdgeGap({
    android: Platform.OS === PlatformType.ANDROID,
    insetBottom: insets.bottom,
  });
};

/** The frame's width left for the content, less the side tabs'. */
export const railFrameWidth = (
  { width, insets }: Pick<PaneRoom, "width" | "insets">,
  placement: TabPlacement
): number => width - insets.left - insets.right - (besideTabs(placement) ? railWidth() : 0);

/** Where the tabs go in this window. */
export const useTabPlacement = (quran: boolean): TabPlacement => {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const textScale = useTextScale();
  const verticalBarEdge = useVerticalBarEdgeIOS();
  const fold = useFold();
  return tabPlacement({
    width,
    insets: { left, right },
    textScale,
    fold: fold.state === FOLD_STATE.NONE ? undefined : fold.band,
    verticalBarEdge,
    quran,
  });
};

type TabsBeside = { placement: TabPlacement };

/** The tabs' placement, for the content they stand beside. */
export const TabsBesideContext = createContext<TabsBeside | null>(null);

type TabsRoomProps = { quran: boolean; children: ReactNode };

/** Gives content beside a rail the frame it leaves, so panes fit there. */
export const TabsRoom = ({ quran, children }: TabsRoomProps) => {
  const placement = useTabPlacement(quran);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const beside = <TabsBesideContext value={{ placement }}>{children}</TabsBesideContext>;
  const outer = use(PaneWidthContext);
  const room = { width, insets: { left: insets.left, right: insets.right } };
  // One tree in every placement, so a turn keeps the screens mounted.
  return (
    <PaneWidthContext value={besideTabs(placement) ? railFrameWidth(room, placement) : outer}>
      {beside}
    </PaneWidthContext>
  );
};

type TabButtons = { items: ReactElement[]; selectedIndex: number };

// The bar's tabs as tab items; `opens` says whether a press on one navigates.
const useTabItems = (
  focused: string | undefined,
  opens: (selected: boolean) => boolean
): TabButtons => {
  const { t } = useTranslation();
  const tabs = useBarTabs();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const items = tabs.map((tab) => {
    const selected = focused === tab.name;
    return (
      <TabBarItem
        key={tab.name}
        label={t(tab.title)}
        icon={tabIcon(tab.name)}
        selected={selected}
        onPress={() => {
          if (!opens(selected)) return;
          void selectionHaptic();
          router.navigate(TAB_HREF[tab.name]);
        }}
      />
    );
  });
  return { items, selectedIndex: tabs.findIndex((tab) => tab.name === focused) };
};

/** The tab bar's buttons: the open tab's press does nothing, it is already in front. */
export const useTabBarButtons = (focused: string | undefined): TabButtons =>
  useTabItems(focused, (selected) => !selected);

/** The buttons beside a page: every press navigates, the open tab's leaves the page over it. */
export const usePageTabButtons = (focused: string | undefined): TabButtons =>
  useTabItems(focused, () => true);

type SideRailProps = {
  /** Inside Apple's side column, below its clock. */
  column?: boolean;
  selectedIndex: number;
  children: ReactNode;
};

/** The tabs down one side, a rail wide: the bar's tab items, the chosen one tinted. */
export const SideRail = ({ column = false, selectedIndex, children }: SideRailProps) => {
  const { direction } = useRTL();
  const tint = useThemeColor("$accentTint");
  const side = getTokenValue("$16", "size");
  const radius = getTokenValue("$control", "radius");
  return (
    <View
      testID={column ? SIDE_RAIL_PART.COLUMN : SIDE_RAIL_PART.RAIL}
      accessibilityRole="tablist"
      style={{
        direction,
        width: railWidth(),
        alignItems: "center",
        // The rail centres its tabs; the column starts them below the clock.
        justifyContent: column ? "flex-start" : "center",
        paddingTop: column ? getTokenValue("$16", "space") : 0,
        gap: getTokenValue("$stack", "space"),
      }}>
      {Children.toArray(children).map((child, index) => (
        <View
          key={index}
          testID={SIDE_RAIL_PART.TAB}
          style={
            index === selectedIndex
              ? { width: side, height: side, backgroundColor: tint, borderRadius: radius }
              : { width: side, height: side }
          }>
          {child}
        </View>
      ))}
    </View>
  );
};

type RouteState = { routes: readonly { name: string; state?: RouteState }[]; index?: number };

/** The tab open under a page of the root stack. */
const tabUnder = (state: RouteState): string | undefined => {
  const host = state.routes.findLast(({ name }) => name === TAB_GROUP)?.state;
  return host?.routes[host.index ?? 0]?.name;
};

type PageTabsProps = { placement: TabPlacement; children: ReactElement };

// The bar over a page and its list where two panes fit and the rail does not.
const PageBar = ({ items, selectedIndex, onHeight }: PageBarProps) => {
  const edgeGap = useTabBarEdgeGap();
  // The toast rides above the bar while its page is in front, as over a tab.
  const setToastFloor = useToastFloorStore((state) => state.setFloor);
  const live = useScreenLive();
  const [owner] = useState(() => Symbol());
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (live) setToastFloor(height, owner);
  }, [setToastFloor, live, height, owner]);
  useEffect(() => {
    if (live) return () => setToastFloor(0, owner);
  }, [setToastFloor, live, owner]);
  return (
    <View
      testID={SIDE_RAIL_PART.BAR}
      pointerEvents="box-none"
      onLayout={({ nativeEvent }) => {
        setHeight(nativeEvent.layout.height);
        onHeight(nativeEvent.layout.height);
      }}
      style={styles.foot}>
      <TabBar selectedIndex={selectedIndex} count={items.length} edgeGap={edgeGap}>
        {items}
      </TabBar>
    </View>
  );
};

type PageBarProps = {
  items: ReactElement[];
  selectedIndex: number;
  onHeight: (height: number) => void;
};

// One tree in every placement, so a fold or a turn keeps the page mounted.
const PageTabs = ({ placement, children }: PageTabsProps) => {
  const focused = useNavigationState(tabUnder);
  const { items, selectedIndex } = usePageTabButtons(focused);
  const two = usePaneLayout().panes === PANES.TWO;
  const [height, setHeight] = useState(0);
  const side = besideTabs(placement) ? (
    <SideRail column={placement.place === TAB_PLACE.COLUMN} selectedIndex={selectedIndex}>
      {items}
    </SideRail>
  ) : null;
  const atEnd = tabsAtEnd(placement);
  const bar = placement.place === TAB_PLACE.BAR && two;
  return (
    <View style={styles.row}>
      {atEnd ? null : side}
      <View style={styles.fill}>
        <BottomTabBarHeightContext value={bar ? height : 0}>{children}</BottomTabBarHeightContext>
        {bar ? <PageBar items={items} selectedIndex={selectedIndex} onHeight={setHeight} /> : null}
      </View>
      {atEnd ? side : null}
    </View>
  );
};

// The tabs beside a root-stack page and its list, placed by the nearest
// TabsRoom: rail, Apple's column, or the bar where two panes show.
export const RouteTabs = ({ children }: { children: ReactElement }) => {
  const beside = use(TabsBesideContext);
  if (!beside) return children;
  return <PageTabs placement={beside.placement}>{children}</PageTabs>;
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: "row" },
  foot: { position: "absolute", start: 0, end: 0, bottom: 0 },
});

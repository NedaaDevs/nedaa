import {
  Children,
  createContext,
  use,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from "react-native";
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
import {
  APPLE_EDGE,
  COLUMN_TABS_TOP,
  TAB_EDGE,
  TAB_PLACE,
  type TabEdge,
  type TabPlacement,
} from "@/constants/TabPlacement";
import { PaneWidthContext } from "@/contexts/PaneWidthContext";
import { useQuranReveal, type RevealPoint } from "@/contexts/QuranRevealContext";
import { useRTL } from "@/contexts/RTLContext";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { OpeningTab, PlatformType, type OpeningTabValue } from "@/enums/app";
import { useBarTabs } from "@/hooks/useBarTabs";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { useFold } from "@/hooks/useFold";
import { useHaptic } from "@/hooks/useHaptic";
import { useScreenLive } from "@/hooks/useScreenLive";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { useTextScale } from "@/hooks/useTextScale";
import { useToastFloorStore } from "@/stores/toastFloor";
import { paneLayout, type PaneRoom } from "@/utils/paneLayout";
import { sidePadding, tabBarEdgeGap } from "@/utils/safeArea";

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
  /** The app's reading direction, which a phone in another language does not share. */
  isRTL: boolean;
  /** The Quran tab is full screen. */
  quran: boolean;
};

// The column's inset says which side it is on; its reported edge follows the
// app's direction even where the column keeps the phone's side.
const columnEdge = (
  reported: VerticalBarEdgeIOS,
  insets: PaneRoom["insets"],
  isRTL: boolean
): TabEdge => {
  const { paddingStart, paddingEnd } = sidePadding(insets, isRTL);
  if (paddingStart !== paddingEnd) return paddingStart > paddingEnd ? TAB_EDGE.START : TAB_EDGE.END;
  return reported === APPLE_EDGE.LEADING ? TAB_EDGE.START : TAB_EDGE.END;
};

// Side tabs that take room move the panes off a vertical fold, and any can
// cross an occluding one. A column as wide as its inset takes none.
export const tabPlacement = ({ quran, verticalBarEdge, isRTL, ...room }: TabRoom): TabPlacement => {
  if (quran) return NONE;
  const column: TabPlacement | null =
    verticalBarEdge === null
      ? null
      : { place: TAB_PLACE.COLUMN, edge: columnEdge(verticalBarEdge, room.insets, isRTL) };
  const onFold = room.fold?.axis === FOLD_AXIS.VERTICAL;
  if (room.fold?.occludesContent) return BAR;
  if (column && (!onFold || sideTabsWidth(room.insets, column) === 0)) return column;
  if (onFold) return BAR;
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

/** Apple's column fills its side inset; it is the only side inset there. */
const columnInset = ({ left, right }: PaneRoom["insets"]): number => Math.max(left, right);

/** The width side tabs take from the frame; in Apple's column, only what its inset lacks. */
export const sideTabsWidth = (insets: PaneRoom["insets"], placement: TabPlacement): number => {
  if (!besideTabs(placement)) return 0;
  const held = placement.place === TAB_PLACE.COLUMN ? columnInset(insets) : 0;
  return Math.max(0, railWidth() - held);
};

/** The frame's width left for the content, less the side tabs'. */
export const railFrameWidth = (
  { width, insets }: Pick<PaneRoom, "width" | "insets">,
  placement: TabPlacement
): number => width - insets.left - insets.right - sideTabsWidth(insets, placement);

/** Where the tabs go in this window. */
export const useTabPlacement = (quran: boolean): TabPlacement => {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const textScale = useTextScale();
  const verticalBarEdge = useVerticalBarEdgeIOS();
  const { isRTL } = useRTL();
  const fold = useFold();
  return tabPlacement({
    width,
    insets: { left, right },
    textScale,
    fold: fold.state === FOLD_STATE.NONE ? undefined : fold.band,
    verticalBarEdge,
    isRTL,
    quran,
  });
};

type TabsBeside = { placement: TabPlacement };

/** The tabs' placement, for the content they stand beside. */
export const TabsBesideContext = createContext<TabsBeside | null>(null);

type TabsRoomProps = { quran: boolean; pushed?: boolean; children: ReactNode };

/** Gives content beside a rail the frame it leaves, so panes fit there. */
export const TabsRoom = ({ quran, pushed = false, children }: TabsRoomProps) => {
  const preferred = useTabPlacement(quran);
  const window = useWindowDimensions();
  // The system can keep its column on the outer display; a compact pushed page uses the full frame.
  const placement =
    pushed &&
    preferred.place === TAB_PLACE.COLUMN &&
    resolveDeviceClass(window) === DEVICE_CLASS.COMPACT
      ? NONE
      : preferred;
  const { width } = window;
  const insets = useSafeAreaInsets();
  const beside = <TabsBesideContext value={{ placement }}>{children}</TabsBesideContext>;
  const outer = use(PaneWidthContext);
  const room = { width, insets: { left: insets.left, right: insets.right } };
  // One tree in every placement, so a turn keeps the screens mounted. Tabs that
  // take no room leave the window's width, and the fold measured in it.
  return (
    <PaneWidthContext
      value={sideTabsWidth(room.insets, placement) > 0 ? railFrameWidth(room, placement) : outer}>
      {beside}
    </PaneWidthContext>
  );
};

type TabButtons = { items: ReactElement[]; selectedIndex: number };

type TabPress = {
  /** Whether a press on the open tab opens it. */
  reopens: boolean;
  open: (href: Href) => void;
  /** The Quran tab grows open from the press. */
  reveals?: boolean;
};

/** Where a press landed; a screen reader's press has no place. */
const pressedAt = (event?: GestureResponderEvent): RevealPoint | undefined => {
  const { pageX: x, pageY: y } = event?.nativeEvent ?? {};
  return x && y ? { x, y } : undefined;
};

const useTabItems = (
  focused: string | undefined,
  { reopens, open, reveals = false }: TabPress
): TabButtons => {
  const { t } = useTranslation();
  const tabs = useBarTabs();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const quran = useQuranReveal();
  const items = tabs.map((tab) => {
    const selected = focused === tab.name;
    return (
      <TabBarItem
        key={tab.name}
        label={t(tab.title)}
        icon={tabIcon(tab.name)}
        selected={selected}
        onPress={(event) => {
          if (selected && !reopens) return;
          void selectionHaptic();
          if (reveals && quran && tab.name === OpeningTab.QURAN) {
            quran.open(pressedAt(event));
            return;
          }
          open(TAB_HREF[tab.name]);
        }}
      />
    );
  });
  return { items, selectedIndex: tabs.findIndex((tab) => tab.name === focused) };
};

const SWITCH_TAB: TabPress = {
  reopens: false,
  open: (href) => router.navigate(href),
  reveals: true,
};
// From a page, navigate would push a second tabs screen over it.
const LEAVE_PAGE: TabPress = { reopens: true, open: (href) => router.dismissTo(href) };

/** The tab bar's buttons: the open tab's press does nothing, it is already in front. */
export const useTabBarButtons = (focused: string | undefined): TabButtons =>
  useTabItems(focused, SWITCH_TAB);

/** The buttons beside a page: every press closes the page, the open tab's too. */
export const usePageTabButtons = (focused: string | undefined): TabButtons =>
  useTabItems(focused, LEAVE_PAGE);

type SideRailProps = {
  /** Inside Apple's side column, below its clock. */
  column?: boolean;
  selectedIndex: number;
  children: ReactNode;
};

/** The tabs down one side, as wide as a rail or Apple's column: the bar's tab items, the chosen one tinted. */
export const SideRail = ({ column = false, selectedIndex, children }: SideRailProps) => {
  const { direction } = useRTL();
  const insets = useSafeAreaInsets();
  const tint = useThemeColor("$accentTint");
  const side = getTokenValue("$16", "size");
  const radius = getTokenValue("$control", "radius");
  return (
    <View
      testID={column ? SIDE_RAIL_PART.COLUMN : SIDE_RAIL_PART.RAIL}
      accessibilityRole="tablist"
      style={{
        direction,
        width: column ? Math.max(railWidth(), columnInset(insets)) : railWidth(),
        alignItems: "center",
        // The rail centres its tabs; the column starts them below the clock.
        justifyContent: column ? "flex-start" : "center",
        paddingTop: column ? COLUMN_TABS_TOP : 0,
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
  const atEnd = tabsAtEnd(placement);
  const { isRTL } = useRTL();
  const { paddingStart, paddingEnd } = sidePadding(useSafeAreaInsets(), isRTL);
  // The column stands in its side's inset, so only the other side is padded.
  const column = placement.place === TAB_PLACE.COLUMN;
  const sides = {
    paddingStart: column && !atEnd ? 0 : paddingStart,
    paddingEnd: column && atEnd ? 0 : paddingEnd,
  };
  const beside = besideTabs(placement);
  // A bar's ground stops at side tabs and runs to the window on a free side.
  const room = {
    paddingStart: beside && !atEnd ? 0 : sides.paddingStart,
    paddingEnd: beside && atEnd ? 0 : sides.paddingEnd,
  };
  const side = beside ? (
    <SideRail column={column} selectedIndex={selectedIndex}>
      {items}
    </SideRail>
  ) : null;
  const bar = placement.place === TAB_PLACE.BAR && two;
  return (
    <View style={[styles.row, sides]}>
      {atEnd ? null : side}
      <View style={styles.fill}>
        <BottomTabBarHeightContext value={bar ? height : 0}>
          <SideTabsRoomContext value={room}>{children}</SideTabsRoomContext>
        </BottomTabBarHeightContext>
        {bar ? <PageBar items={items} selectedIndex={selectedIndex} onHeight={setHeight} /> : null}
      </View>
      {atEnd ? side : null}
    </View>
  );
};

// The tabs beside a root-stack page and its list, placed by the nearest
// TabsRoom: rail, Apple's column, or the bar where two panes show. It pads
// the side insets, so the sky around it runs to the window's edges.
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

import { use, useContext, useEffect, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { router, useIsFocused } from "expo-router";
import {
  Tabs,
  BottomTabBarHeightCallbackContext,
  BottomTabBarHeightContext,
  type BottomTabBarProps,
} from "expo-router/js-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

// Stores
import { useQuranStore } from "@/stores/quran";
import { usePreferencesStore } from "@/stores/preferences";
import { useTabBarFrameStore } from "@/stores/tabBarFrame";

// Enums
import { HiddenTab, OpeningTab } from "@/enums/app";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { FOLD_STATE } from "@/constants/Fold";
import { PANES } from "@/constants/Panes";
import { TAB_BAR_POSITION, TAB_PLACE, type TabPlacement } from "@/constants/TabPlacement";
import { TAB_BAR_MORPH, TAB_BAR_MORPH_MODE, TAB_ITEMS, type TabItem } from "@/constants/TabBar";

// Contexts
import { useRTL } from "@/contexts/RTLContext";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { TabBarScrollContext, useTabBarScroll } from "@/contexts/TabBarScrollContext";

// Hooks
import { useBarTabs } from "@/hooks/useBarTabs";
import { useFold } from "@/hooks/useFold";
import { useHaptic } from "@/hooks/useHaptic";
import { useQuranPreload } from "@/hooks/useQuranPreload";
import { useKeyboardShown } from "@/hooks/useKeyboardShown";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";
import { useTextScale } from "@/hooks/useTextScale";
import { useTodayPlace } from "@/hooks/useTodayPlace";

import { QuranContentDB } from "@/services/quran-content-db";

// Utils
import { paneLayout } from "@/utils/paneLayout";
import { sidePadding } from "@/utils/safeArea";
import { tabBarMayCollapse } from "@/utils/tabBarScroll";

// Components
import { AudioPlayer } from "@/components/audio/AudioPlayer";
import { PlaceScope } from "@/components/places/PlaceScope";
import { Box } from "@/components/ui/box";
import {
  RAIL_PLAYER_ID,
  SideRail,
  TAB_HREF,
  TabsRoom,
  besideTabs,
  railFrameWidth,
  sideTabsWidth,
  tabsAtEnd,
  useTabBarButtons,
  useTabBarEdgeGap,
  useTabPlacement,
} from "@/components/ui/side-rail";
import { TabBar, TabBarDock } from "@/components/ui/tab-bar-item";
import {
  openTabBar,
  resetTabBar,
  useTabBarScrollValues,
} from "@/components/ui/tab-bar-item/scroll";
import { tabIcon } from "@/components/ui/tab-bar-item/tabIcon";
import QuranRevealHost from "@/components/navigation/QuranRevealHost";
import { tabScreenLayout } from "@/components/navigation/screen-edge";

/** Every route the tabs declare: the bar's tabs, then the ones it hides. */
export const TAB_ROUTES = [...TAB_ITEMS.map((tab) => tab.name), ...Object.values(HiddenTab)];

export const TAB_BAR_PART = { FRAME: "tab-bar-frame" } as const;

// Reads only the tab state; a press switches tabs by href through the router.
type AppTabBarProps = Pick<BottomTabBarProps, "state"> & {
  tabs: readonly TabItem[];
  readerActive: boolean;
};

const AppTabBar = ({ state, tabs, readerActive }: AppTabBarProps) => {
  const { t } = useTranslation();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  // The tab view gives each screen this height, so a screen under the floating
  // bar knows how much room to leave.
  const reportHeight = useContext(BottomTabBarHeightCallbackContext);
  const setFrameHeight = useTabBarFrameStore((state) => state.setHeight);
  const covered = useTabBarFrameStore((state) => state.covers > 0);
  const focused = state.routes[state.index].name;
  // Quran is full screen, so the mini player pads the bottom inset.
  const tabBarHidden = focused === OpeningTab.QURAN;
  const todayPlace = useTodayPlace();
  // The open tab decides, so a page pushed over Quran leaves its reader alone.
  const placement = useTabPlacement(tabBarHidden);
  const bar = useTabBarScroll();
  const reduced = useReducedMotion();
  const screenReader = useScreenReader();
  const textSize = usePreferencesStore((s) => s.textSize);
  const { fontScale } = useWindowDimensions();
  const keyboard = useKeyboardShown();
  // False while a screen pushed over the tabs hides the bar.
  const shown = useIsFocused();
  const { items, selectedIndex } = useTabBarButtons(focused);
  const chosen = tabs[selectedIndex];
  // A tab off the bar has no button to fold into, so its bar stays open.
  const mayFold =
    placement.place === TAB_PLACE.BAR &&
    chosen !== undefined &&
    tabBarMayCollapse({
      screenReader,
      textSize,
      fontScale,
      covered,
      hidden: tabBarHidden,
      keyboard,
    });
  const fade = reduced || TAB_BAR_MORPH_MODE === TAB_BAR_MORPH.FADE;

  useEffect(() => {
    if (!bar) return;
    bar.enabled.set(mayFold);
    bar.reduced.set(reduced);
  }, [bar, mayFold, reduced]);

  // A new tab, a cover, a pushed screen, the keyboard or a rule that keeps the
  // bar open each bring it back open at once.
  useEffect(() => {
    if (bar) resetTabBar(bar);
  }, [bar, focused, covered, shown, mayFold]);

  const fold =
    bar && chosen
      ? {
          progress: bar.progress,
          fade,
          button: {
            icon: tabIcon(chosen.name),
            label: t("a11y.tab.expand"),
            hint: t("a11y.tab.expandHint", { tab: t(chosen.title) }),
            onPress: () => {
              void selectionHaptic();
              openTabBar(bar);
            },
          },
        }
      : undefined;

  const edgeGap = useTabBarEdgeGap();
  const side = besideTabs(placement);
  const atEnd = tabsAtEnd(placement);
  const pane = useFootPane(placement);
  const { isRTL } = useRTL();
  const insets = useSafeAreaInsets();
  const column = placement.place === TAB_PLACE.COLUMN;
  // Apple's column is the side inset itself, so the tabs stand in it.
  const sides = column ? undefined : sidePadding(insets, isRTL);
  const report = (height: number) => {
    reportHeight?.(height);
    setFrameHeight(height);
  };

  const rail = (
    <View style={styles.side}>
      <SideRail column={column} selectedIndex={selectedIndex}>
        {items}
      </SideRail>
    </View>
  );

  // One frame and one player in every placement, so a turn, an unfold or a
  // tab change only moves them; side tabs fill the frame on their side, read
  // before the player at the start edge and after it at the end.
  return (
    // Today can be dark for its city while the app is light, and the tabs lie over it.
    <PlaceScope place={focused === OpeningTab.HOME ? todayPlace : null}>
      <Box
        testID={TAB_BAR_PART.FRAME}
        // The frame spans the screen; the gaps beside the pill stay the screen's.
        pointerEvents="box-none"
        onLayout={side ? undefined : ({ nativeEvent }) => report(nativeEvent.layout.height)}
        {...sides}
        {...(tabBarHidden
          ? { backgroundColor: "$backgroundSecondary" }
          : side
            ? {
                position: "absolute",
                top: 0,
                bottom: 0,
                start: 0,
                end: 0,
                // Above the scenes, which follow the frame when it is read first.
                zIndex: "$1",
                alignItems: atEnd ? "flex-end" : "flex-start",
              }
            : { position: "absolute", start: 0, end: 0, bottom: 0 })}>
        {side && !atEnd ? rail : null}
        <View
          testID={RAIL_PLAYER_ID}
          pointerEvents="box-none"
          // Beside side tabs only the player takes room at the foot.
          onLayout={
            side
              ? ({ nativeEvent }) => {
                  const { height } = nativeEvent.layout;
                  report(height > 0 ? height + edgeGap : 0);
                }
              : undefined
          }
          style={side ? { position: "absolute", bottom: edgeGap, ...pane } : undefined}>
          <TabBarDock progress={fold?.progress} fade={fade} overBar={!tabBarHidden}>
            <AudioPlayer hideQuran={readerActive && tabBarHidden} padBottomInset={tabBarHidden} />
          </TabBarDock>
        </View>
        {side
          ? atEnd && rail
          : !tabBarHidden &&
            !covered && (
              <TabBar
                selectedIndex={selectedIndex}
                count={tabs.length}
                fold={fold}
                edgeGap={edgeGap}>
                {items}
              </TabBar>
            )}
      </Box>
    </PlaceScope>
  );
};

// The page pane's foot beside side tabs: the end pane, or the one pane.
// On a hinge it is the screen's own end pane.
const useFootPane = (placement: TabPlacement) => {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const textScale = useTextScale();
  const { isRTL } = useRTL();
  const frame = railFrameWidth({ width, insets }, placement);
  const fold = useFold();
  const layout = paneLayout({
    width: frame,
    insets: { left: 0, right: 0 },
    textScale,
    fold: fold.state === FOLD_STATE.NONE ? undefined : fold.band,
  });
  const lead =
    sidePadding(insets, isRTL).paddingStart +
    (tabsAtEnd(placement) ? 0 : sideTabsWidth(insets, placement));
  return layout.panes === PANES.TWO
    ? { start: lead + layout.lead + layout.start + layout.gap, width: layout.end }
    : { start: lead + layout.lead, width: layout.width };
};

type FrameInsetProps = { frame: boolean; children: ReactNode };

// The tab view gives a scene no inset when its frame comes first, so the
// scene reads the frame's reported height there.
const FrameInset = ({ frame, children }: FrameInsetProps) => {
  const viewInset = use(BottomTabBarHeightContext);
  const frameHeight = useTabBarFrameStore((state) => state.height);
  return (
    <BottomTabBarHeightContext value={frame ? frameHeight : viewInset}>
      {children}
    </BottomTabBarHeightContext>
  );
};

const styles = StyleSheet.create({
  // A row, so the strip inside stands the frame's full height.
  side: { flex: 1, flexDirection: "row" },
});

// Honoured once per app launch: the effect below runs again when the bar changes, and
// re-navigating then would yank the user out of whatever tab they were on.
let openingTabApplied = false;

let contentDbWarmupStarted = false;

const TabsLayout = () => {
  // The immersive reader owns the whole screen — the global Listen mini-player
  // would overlay the page and disrupt reading, so suppress it there.
  const readerActive = useQuranStore((s) => s.readerActive);
  const { t } = useTranslation();
  const tabs = useBarTabs();
  const tabBarScroll = useTabBarScrollValues();
  useQuranPreload();
  // The insets and side tabs' room on every screen but Quran's, which has no tabs.
  const placement = useTabPlacement(false);
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const { paddingStart, paddingEnd } = sidePadding(insets, isRTL);
  const tabsWidth = sideTabsWidth(insets, placement);
  const atEnd = tabsAtEnd(placement);
  const sideTabsRoom = {
    paddingStart: paddingStart + (atEnd ? 0 : tabsWidth),
    paddingEnd: paddingEnd + (atEnd ? tabsWidth : 0),
  };
  // Start-edge side tabs go before the scene, so a screen reader reaches them first.
  const tabsFirst = besideTabs(placement) && !atEnd;

  useEffect(() => {
    if (contentDbWarmupStarted) return;
    contentDbWarmupStarted = true;
    void QuranContentDB.warmInstalledContentDb();
  }, []);

  // Land on the user's chosen tab. The preference is persisted, so wait for
  // rehydration or the stored choice is missed on a cold start.
  useEffect(() => {
    if (openingTabApplied) return;

    const apply = () => {
      if (openingTabApplied) return;
      openingTabApplied = true;

      const stored = usePreferencesStore.getState().openingTab;
      if (stored === OpeningTab.HOME) return;
      // A tab chosen in another locale may be off the bar; home stands in for it.
      if (!tabs.some((tab) => tab.name === stored)) return;

      router.replace(TAB_HREF[stored]);
    };

    if (usePreferencesStore.persist.hasHydrated()) {
      apply();
      return;
    }
    return usePreferencesStore.persist.onFinishHydration(apply);
  }, [tabs]);

  const renderTabBar = ({ state }: BottomTabBarProps) => (
    <AppTabBar state={state} tabs={tabs} readerActive={readerActive} />
  );

  // Every tab route is declared; the bar shows TAB_ITEMS alone.
  // The bar folds as the tabs' lists scroll; both read the fold from here.
  return (
    <QuranRevealHost>
      <TabBarScrollContext value={tabBarScroll}>
        <Tabs
          tabBar={renderTabBar}
          screenOptions={({ route }) => {
            const quran = route.name === OpeningTab.QURAN;
            return {
              headerShown: false,
              tabBarPosition: !quran && tabsFirst ? TAB_BAR_POSITION.FIRST : TAB_BAR_POSITION.LAST,
            };
          }}
          screenLayout={(props) => {
            const quran = props.route.name === OpeningTab.QURAN;
            return (
              <TabsRoom quran={quran}>
                <SideTabsRoomContext value={quran ? null : sideTabsRoom}>
                  <FrameInset frame={!quran && tabsFirst}>{tabScreenLayout(props)}</FrameInset>
                </SideTabsRoomContext>
              </TabsRoom>
            );
          }}>
          {TAB_ROUTES.map((name) => {
            const item = TAB_ITEMS.find((tab) => tab.name === name);
            return (
              <Tabs.Screen key={name} name={name} options={item && { title: t(item.title) }} />
            );
          })}
        </Tabs>
      </TabBarScrollContext>
    </QuranRevealHost>
  );
};

export default TabsLayout;

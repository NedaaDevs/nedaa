import { useContext, useEffect } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { router, useIsFocused, type Href } from "expo-router";
import {
  Tabs,
  BottomTabBarHeightCallbackContext,
  type BottomTabBarProps,
} from "expo-router/js-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

// Stores
import { useQuranStore } from "@/stores/quran";
import { usePreferencesStore } from "@/stores/preferences";
import { useTabBarFrameStore } from "@/stores/tabBarFrame";

// Enums
import { HiddenTab, OpeningTab, PlatformType, type OpeningTabValue } from "@/enums/app";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { TAB_BAR_MORPH, TAB_BAR_MORPH_MODE, TAB_ITEMS, type TabItem } from "@/constants/TabBar";

// Contexts
import { TabBarScrollContext, useTabBarScroll } from "@/contexts/TabBarScrollContext";

// Hooks
import { useBarTabs } from "@/hooks/useBarTabs";
import { useHaptic } from "@/hooks/useHaptic";
import { useKeyboardShown } from "@/hooks/useKeyboardShown";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";

import { QuranContentDB } from "@/services/quran-content-db";

// Utils
import { tabBarEdgeGap } from "@/utils/safeArea";
import { tabBarMayCollapse } from "@/utils/tabBarScroll";

// Components
import { AudioPlayer } from "@/components/audio/AudioPlayer";
import { Box } from "@/components/ui/box";
import { TabBar, TabBarDock, TabBarItem } from "@/components/ui/tab-bar-item";
import {
  openTabBar,
  resetTabBar,
  useTabBarScrollValues,
} from "@/components/ui/tab-bar-item/scroll";
import { tabIcon } from "@/components/ui/tab-bar-item/tabIcon";
import { tabScreenLayout } from "@/components/navigation/screen-edge";

/** Where each bar tab lives; the opening-tab preference lands there too. */
const TAB_HREF = {
  [OpeningTab.HOME]: BACK_DESTINATION.HOME.href,
  [OpeningTab.QURAN]: BACK_DESTINATION.QURAN.href,
  [OpeningTab.ATHKAR]: BACK_DESTINATION.ATHKAR.href,
  [OpeningTab.TOOLS]: BACK_DESTINATION.TOOLS.href,
} as const satisfies Record<OpeningTabValue, Href>;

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
  const insets = useSafeAreaInsets();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  // The tab view gives each screen this height, so a screen under the floating
  // bar knows how much room to leave.
  const reportHeight = useContext(BottomTabBarHeightCallbackContext);
  const setFrameHeight = useTabBarFrameStore((state) => state.setHeight);
  const covered = useTabBarFrameStore((state) => state.covers > 0);
  const focused = state.routes[state.index].name;
  // Quran is full screen, so the mini player pads the bottom inset.
  const tabBarHidden = focused === OpeningTab.QURAN;
  const bar = useTabBarScroll();
  const reduced = useReducedMotion();
  const screenReader = useScreenReader();
  const textSize = usePreferencesStore((s) => s.textSize);
  const { fontScale } = useWindowDimensions();
  const keyboard = useKeyboardShown();
  // False while a screen pushed over the tabs hides the bar.
  const shown = useIsFocused();
  const selectedIndex = tabs.findIndex((tab) => tab.name === focused);
  const chosen = tabs[selectedIndex];
  // A tab off the bar has no button to fold into, so its bar stays open.
  const mayFold =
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

  return (
    <Box
      testID={TAB_BAR_PART.FRAME}
      // The frame spans the screen; the gaps beside the pill stay the screen's.
      pointerEvents="box-none"
      onLayout={({ nativeEvent }) => {
        reportHeight?.(nativeEvent.layout.height);
        setFrameHeight(nativeEvent.layout.height);
      }}
      {...(tabBarHidden
        ? { backgroundColor: "$backgroundSecondary" }
        : { position: "absolute", start: 0, end: 0, bottom: 0 })}>
      <TabBarDock progress={fold?.progress} fade={fade} overBar={!tabBarHidden}>
        <AudioPlayer hideQuran={readerActive && tabBarHidden} padBottomInset={tabBarHidden} />
      </TabBarDock>
      {!tabBarHidden && !covered && (
        <TabBar
          selectedIndex={selectedIndex}
          count={tabs.length}
          fold={fold}
          edgeGap={tabBarEdgeGap({
            android: Platform.OS === PlatformType.ANDROID,
            insetBottom: insets.bottom,
          })}>
          {tabs.map((tab) => {
            const route = state.routes.find((candidate) => candidate.name === tab.name);
            if (!route) return null;
            const selected = focused === tab.name;
            return (
              <TabBarItem
                key={route.key}
                label={t(tab.title)}
                icon={tabIcon(tab.name)}
                selected={selected}
                onPress={() => {
                  if (selected) return;
                  void selectionHaptic();
                  router.navigate(TAB_HREF[tab.name]);
                }}
              />
            );
          })}
        </TabBar>
      )}
    </Box>
  );
};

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
    <TabBarScrollContext value={tabBarScroll}>
      <Tabs
        tabBar={renderTabBar}
        screenOptions={{ headerShown: false }}
        screenLayout={tabScreenLayout}>
        {TAB_ROUTES.map((name) => {
          const item = TAB_ITEMS.find((tab) => tab.name === name);
          return <Tabs.Screen key={name} name={name} options={item && { title: t(item.title) }} />;
        })}
      </Tabs>
    </TabBarScrollContext>
  );
};

export default TabsLayout;

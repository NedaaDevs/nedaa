import { createContext, use, type ComponentType } from "react";
import type { ScrollViewProps } from "react-native";
import type { SharedValue } from "react-native-reanimated";

/** The bar's fold, on the UI thread: nothing re-renders on scroll. */
export type TabBarScroll = {
  /** 0 open, 1 closed, linear in time; each part eases its own stretch. */
  progress: SharedValue<number>;
  /** Where the bar is headed: closed, or open. */
  collapsed: SharedValue<boolean>;
  /** When a pending open fires, on the scroll's clock; 0 when none waits. */
  restUntil: SharedValue<number>;
  /** False while the bar must stay open. */
  enabled: SharedValue<boolean>;
  reduced: SharedValue<boolean>;
  /** A tab's list: its scroll folds the bar, so it takes no onScroll. */
  ScrollView: ComponentType<Omit<ScrollViewProps, "onScroll">>;
};

// Holds no Reanimated import, so the sky's lists load without it off the tabs.
export const TabBarScrollContext = createContext<TabBarScroll | null>(null);

export const useTabBarScroll = (): TabBarScroll | null => use(TabBarScrollContext);

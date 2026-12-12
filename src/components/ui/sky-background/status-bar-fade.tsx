import type { Ref } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type ScrollViewProps,
} from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";

import { SKY_PART } from "@/components/ui/sky-background/parts";
import { useTabBarScroll } from "@/contexts/TabBarScrollContext";
import { PlatformType } from "@/enums/app";
import { useStatusBarFade } from "@/hooks/useStatusBarFade";
import { statusBarMaskImage } from "@/utils/sky";

/**
 * A scroll view's props, with its ref, which reaches the scroll view itself.
 * On a tab the list's own handler reads the scroll, so it takes no onScroll.
 */
export type FadeScrollViewProps = Omit<ScrollViewProps, "onScroll"> & {
  ref?: Ref<ScrollViewInstance>;
};

/** A scroll view whose content fades out under the status bar. */
export const StatusBarFadeScrollView = (props: FadeScrollViewProps) => {
  const fade = useStatusBarFade();
  // On a tab, the list's scroll folds the tab bar.
  const List = useTabBarScroll()?.ScrollView ?? ScrollView;
  if (!fade) return <List {...props} />;
  // On Android a mask keeps a window-sized bitmap for each mounted screen.
  if (Platform.OS === PlatformType.ANDROID) {
    // The edge takes whole dp: rounded down, it stops short of resting content.
    const start = Math.floor(fade.hidden + fade.ramp);
    return <List {...props} fadingEdgeLength={{ start, end: 0 }} />;
  }
  return (
    <MaskedView
      testID={SKY_PART.STATUS_BAR_MASK}
      style={styles.fill}
      maskElement={
        <View
          testID={SKY_PART.STATUS_BAR_MASK_IMAGE}
          style={[styles.fill, { experimental_backgroundImage: statusBarMaskImage(fade) }]}
        />
      }>
      <List {...props} />
    </MaskedView>
  );
};

const styles = StyleSheet.create({ fill: { flex: 1 } });

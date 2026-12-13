import { requireOptionalNativeModule } from "expo";
import { AccessibilityInfo, findNodeHandle, Platform, type HostInstance } from "react-native";

import { PlatformType } from "@/enums/app";

/** Moves screen-reader focus to a view, when there is one. */
export const focusOn = (node: HostInstance | null | undefined) => {
  if (node) AccessibilityInfo.sendAccessibilityEvent(node, "focus");
};

type ScreenReaderFocusModule = {
  restoreFocus: (viewTag: number) => Promise<void>;
};

/** Returns reader focus to a sheet's opener once its screen is reachable again. */
export const restoreFocusOn = (node: HostInstance | null | undefined) => {
  if (!node) return;
  if (Platform.OS === PlatformType.ANDROID) {
    const native = requireOptionalNativeModule<ScreenReaderFocusModule>("ExpoScreenReaderFocus");
    const tag = findNodeHandle(node);
    if (native && typeof tag === "number") {
      // The opener can unmount while Android is resolving its native view.
      void native.restoreFocus(tag).catch(() => {});
      return;
    }
  }
  focusOn(node);
};

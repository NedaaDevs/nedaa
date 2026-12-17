import type { ViewInstance } from "react-native";

import type { WindowRect } from "@/utils/sky";

/**
 * Hands a view's box in window points to `report` as it measures. Hands none
 * once the view has unmounted, nor for the empty box Fabric answers with for a
 * view it has not laid out.
 */
export const measureNow = (view: ViewInstance | null, report: (box: WindowRect) => void) =>
  view?.measureInWindow((x, y, width, height) => {
    if (width > 0 || height > 0) report({ x, y, width, height });
  });

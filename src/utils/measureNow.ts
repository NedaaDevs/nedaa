import type { ViewInstance } from "react-native";

import type { WindowRect } from "@/utils/sky";

/** Hands a view's box in window points to `report` as it measures; none once unmounted. */
export const measureNow = (view: ViewInstance | null, report: (box: WindowRect) => void) =>
  view?.measureInWindow((x, y, width, height) => report({ x, y, width, height }));

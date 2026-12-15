import type { Layout, Marker } from "@quran.ws/qvp-react-native";

import { ENGINE_PAGE_UNITS } from "@/constants/QuranEngine";

export type MarkFit = Pick<Layout, "fitScale" | "fitX" | "fitY">;

// An ayah mark from `ayahMarksView`, in the page view's own units. The engine
// gives it in viewport px before the fit; Android's px are density times dp.
export const markInView = (mark: Marker, fit: MarkFit, density: number): Marker => ({
  ...mark,
  cx: (fit.fitX + fit.fitScale * mark.cx) / density,
  cy: (fit.fitY + fit.fitScale * mark.cy) / density,
  r: (fit.fitScale * mark.r) / density,
});

// The old reader's medallion box stands this far over the ink, in page units;
// the engine's mark circle is the ink itself.
export const MARK_BOX_PAD = 2.7;

// The top of a mark's medallion box, as the old reader measures it.
export const markBoxTop = (mark: Marker, viewWidth: number): number =>
  mark.cy - mark.r - (MARK_BOX_PAD * viewWidth) / ENGINE_PAGE_UNITS;

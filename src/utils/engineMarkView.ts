import type { Layout, Marker } from "@quran.ws/qvp-react-native";

export type MarkFit = Pick<Layout, "fitScale" | "fitX" | "fitY">;

// An ayah mark from `ayahMarksView`, in the page view's own units. The engine
// gives it in viewport px before the fit; Android's px are density times dp.
export const markInView = (mark: Marker, fit: MarkFit, density: number): Marker => ({
  ...mark,
  cx: (fit.fitX + fit.fitScale * mark.cx) / density,
  cy: (fit.fitY + fit.fitScale * mark.cy) / density,
  r: (fit.fitScale * mark.r) / density,
});

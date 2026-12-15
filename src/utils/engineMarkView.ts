import type { Layout, Marker } from "@quran.ws/qvp-react-native";

import { MUTASHABIHAT_DOT } from "@/constants/Quran";
import { MADINAH_KABIR_CROWN } from "@/utils/engineDress";

export type MarkFit = Pick<Layout, "fitScale" | "fitX" | "fitY">;

// An ayah mark from `ayahMarksView`, in the page view's own units. The engine
// gives it in viewport px before the fit; Android's px are density times dp.
export const markInView = (mark: Marker, fit: MarkFit, density: number): Marker => ({
  ...mark,
  cx: (fit.fitX + fit.fitScale * mark.cx) / density,
  cy: (fit.fitY + fit.fitScale * mark.cy) / density,
  r: (fit.fitScale * mark.r) / density,
});

// The centre of the similar-verse dot over a mark: the dot's gap above the
// crown's ink, which rises over the mark's circle in step with its radius.
export const similarDotY = (mark: Marker): number =>
  mark.cy - mark.r * (1 + MADINAH_KABIR_CROWN) - MUTASHABIHAT_DOT.gap - MUTASHABIHAT_DOT.size / 2;

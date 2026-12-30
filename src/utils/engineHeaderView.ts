import type { SurahHeader } from "@quran.ws/qvp-react-native";
import { PixelRatio, Platform } from "react-native";

import { PlatformType } from "@/enums/app";

export type HeaderView = Pick<SurahHeader, "surah" | "x0" | "y0" | "x1" | "y1">;

// Boxes from `surahHeadersView` in points: Android's engine gives them in px.
export const headersInPoints = (headers: readonly HeaderView[]): HeaderView[] => {
  const density = Platform.OS === PlatformType.ANDROID ? PixelRatio.get() : 1;
  return headers.map(({ surah, x0, y0, x1, y1 }) => ({
    surah,
    x0: x0 / density,
    y0: y0 / density,
    x1: x1 / density,
    y1: y1 / density,
  }));
};

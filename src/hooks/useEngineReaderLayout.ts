import { Platform, useWindowDimensions } from "react-native";

import { PlatformType } from "@/enums/app";
import { SpreadPreference } from "@/enums/quran";
import { ReaderLayoutMode, resolveReaderLayout, type ReaderLayout } from "@/utils/readerSpread";

// Spreads wherever two pages fit, and on a sideways iPad that would show one;
// today's stored two-page choice is left as it is.
export const engineReaderLayout = (
  size: { width: number; height: number },
  isPad: boolean
): ReaderLayout => {
  const layout = resolveReaderLayout({ ...size, spreadPreference: SpreadPreference.AUTO });
  return isPad && layout.mode === ReaderLayoutMode.SINGLE && layout.isLandscape
    ? { ...layout, mode: ReaderLayoutMode.SPREAD }
    : layout;
};

export const useEngineReaderLayout = (): ReaderLayout => {
  const { width, height } = useWindowDimensions();
  return engineReaderLayout({ width, height }, Platform.OS === PlatformType.IOS && Platform.isPad);
};

import { Platform, useWindowDimensions } from "react-native";

import { PlatformType } from "@/enums/app";
import { SpreadPreference } from "@/enums/quran";
import { ReaderLayoutMode, resolveReaderLayout, type ReaderLayout } from "@/utils/readerSpread";

// Spreads wherever two pages fit, and on a sideways iPad that would show one.
// The engine always takes the automatic choice: the stored two-page setting
// belongs to the image reader and does not reach it.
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

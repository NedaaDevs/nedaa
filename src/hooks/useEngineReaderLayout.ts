import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";

import { PlatformType } from "@/enums/app";
import { SpreadPreference } from "@/enums/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { ENGINE_PAGE_ASPECT, enginePageBox, enginePagePlace } from "@/utils/enginePageBox";
import { ReaderLayoutMode, resolveReaderLayout, type ReaderLayout } from "@/utils/readerSpread";

type WindowSize = { width: number; height: number };

export type EngineReaderDevice = {
  isPad: boolean;
  insets: EdgeInsets;
  // The reader's choice of two pages where they fit.
  twoPages: boolean;
};

// Each half of the reader, less the gutter, holds a page as tall as the
// screen allows, so each of the two pages is as large as one page alone.
const twoWholePagesFit = (size: WindowSize, insets: EdgeInsets): boolean => {
  const box = enginePageBox(
    enginePagePlace({
      mode: ReaderLayoutMode.SPREAD,
      isLarge: true,
      frame: { width: size.width - insets.left - insets.right, height: size.height - insets.top },
      bottomInset: insets.bottom,
    })
  );
  return box.w > 0 && box.w === Math.floor(box.h / ENGINE_PAGE_ASPECT);
};

const automaticLayout = (size: WindowSize): ReaderLayout =>
  resolveReaderLayout({ ...size, spreadPreference: SpreadPreference.AUTO });

// Any large window but an iPad offers two pages where two fit at one page's
// size. An iPad keeps its own rule: two pages sideways, with no choice.
export const engineTwoPagesOffered = (
  size: WindowSize,
  { isPad, insets }: Pick<EngineReaderDevice, "isPad" | "insets">
): boolean => {
  if (isPad) return false;
  const layout = automaticLayout(size);
  return (
    layout.mode === ReaderLayoutMode.SPREAD || (layout.isLarge && twoWholePagesFit(size, insets))
  );
};

// Two pages where they fit and the reader keeps them, and on a turned iPad.
// The image reader's stored spread setting does not reach the engine.
export const engineReaderLayout = (size: WindowSize, device: EngineReaderDevice): ReaderLayout => {
  const layout = automaticLayout(size);
  if (device.isPad) {
    return layout.mode === ReaderLayoutMode.SINGLE && layout.isLandscape
      ? { ...layout, mode: ReaderLayoutMode.SPREAD }
      : layout;
  }
  if (!engineTwoPagesOffered(size, device)) return layout;
  return { ...layout, mode: device.twoPages ? ReaderLayoutMode.SPREAD : ReaderLayoutMode.SINGLE };
};

const useIsPad = () => Platform.OS === PlatformType.IOS && Platform.isPad;

export const useEngineReaderLayout = (): ReaderLayout => {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const twoPages = useQuranReaderStore((s) => s.twoPages);
  return engineReaderLayout({ width, height }, { isPad: useIsPad(), insets, twoPages });
};

// Whether this screen offers the choice of two pages.
export const useEngineTwoPagesOffered = (): boolean => {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return engineTwoPagesOffered({ width, height }, { isPad: useIsPad(), insets });
};

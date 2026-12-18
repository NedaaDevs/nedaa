import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlatformType } from "@/enums/app";
import { ReadingMode } from "@/enums/quranReader";
import { useEngineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { enginePageSizeOf, useEnginePageSizeRule } from "@/hooks/useEnginePageSize";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useQuranReaderStore } from "@/stores/quranReader";
import { ENGINE_SPREAD_GUTTER, enginePageFrame, enginePagePlace } from "@/utils/enginePageBox";

/**
 * How far two facing pages move to stay centred on the window, and so on the
 * hinge, while Apple's side column takes width from one side. They move only
 * into their own free margin: pages that fill the room, and text, stay put.
 */
export const useHingeShift = (spread: boolean): number => {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { mode, isLarge } = useEngineReaderLayout();
  const { readingMode } = useReaderPage();
  const stored = useQuranReaderStore((s) => s.pageSize);
  const frame = { width: width - insets.left - insets.right, height: height - insets.top };
  const { preset } = useEnginePageSizeRule(frame);

  const offset = (insets.right - insets.left) / 2;
  const moves = spread && readingMode === ReadingMode.PAGES && Platform.OS === PlatformType.IOS;
  if (!moves || offset === 0) return 0;

  const place = enginePagePlace({ mode, isLarge, frame, bottomInset: insets.bottom });
  const { shown } = enginePageFrame({ ...place, size: enginePageSizeOf(stored, preset) });
  const margin = Math.max(0, (frame.width - 2 * shown.w - ENGINE_SPREAD_GUTTER) / 2);
  return Math.sign(offset) * Math.min(Math.abs(offset), margin);
};

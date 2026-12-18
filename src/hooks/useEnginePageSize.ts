import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { EnginePageSize } from "@/enums/quranReader";
import { useEngineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import type { Frame } from "@/hooks/useMeasuredFrame";
import { useQuranReaderStore } from "@/stores/quranReader";
import {
  defaultEnginePageSize,
  enginePagePlace,
  enginePageSizeApplies,
} from "@/utils/enginePageBox";

export type EnginePageSizeRule = {
  // Whether this screen offers two page sizes.
  offered: boolean;
  // The size the pages take until the reader picks one.
  preset: EnginePageSize;
};

// What this screen offers and shows before a pick. Without the reader's
// measured box it goes by the window under the status bar.
export const useEnginePageSizeRule = (frame?: Frame | null): EnginePageSizeRule => {
  const layout = useEngineReaderLayout();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const place = enginePagePlace({
    mode: layout.mode,
    isLarge: layout.isLarge,
    frame: frame ?? { width, height: height - insets.top },
    bottomInset: insets.bottom,
  });
  return { offered: enginePageSizeApplies(place), preset: defaultEnginePageSize(place) };
};

// The size a stored pick stands for: the screen's preset until the reader picks.
export const enginePageSizeOf = (
  stored: EnginePageSize | null,
  preset: EnginePageSize
): EnginePageSize => stored ?? preset;

export type EnginePageSizeState = {
  // False until the stored pick is read: the pages wait, so a stored size
  // never shows as the default first.
  ready: boolean;
  // The size the pages take now: the stored pick, or the one being tried.
  pageSize: EnginePageSize;
  // True while the reader has yet to pick on a screen that offers the choice.
  asking: boolean;
  // Whether this screen offers two page sizes.
  offered: boolean;
  // Tries a size on the live page without storing it.
  tryOut: (size: EnginePageSize) => void;
  // Stores the size being tried.
  confirm: () => void;
};

// The reader's page size, and the first-open pick on the live page.
// `ask` reopens the pick over a stored one, for developer routes.
export const useEnginePageSize = (
  frame: Frame | null,
  { ask = false }: { ask?: boolean } = {}
): EnginePageSizeState => {
  const stored = useQuranReaderStore((state) => state.pageSize);
  const setPageSize = useQuranReaderStore((state) => state.setPageSize);
  const { offered, preset } = useEnginePageSizeRule(frame);
  const ready = usePersistHydrated(useQuranReaderStore.persist);
  const [tried, setTried] = useState<EnginePageSize | null>(null);
  const [asked, setAsked] = useState(false);

  const asking = ready && frame !== null && offered && !asked && (ask || stored === null);
  const fallback = enginePageSizeOf(stored, preset);
  const pageSize = asking ? (tried ?? fallback) : fallback;

  return {
    ready,
    pageSize,
    asking,
    offered,
    tryOut: setTried,
    confirm: () => {
      setPageSize(pageSize);
      setAsked(true);
    },
  };
};

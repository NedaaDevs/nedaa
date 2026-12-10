import { useWindowDimensions } from "react-native";

import { SpreadPreference } from "@/enums/quran";
import { resolveReaderLayout, type ReaderLayout } from "@/utils/readerSpread";

// The engine reader spreads wherever two pages fit; the stored two-page
// choice belongs to today's reader and is left as it is.
export const useEngineReaderLayout = (): ReaderLayout => {
  const { width, height } = useWindowDimensions();
  return resolveReaderLayout({ width, height, spreadPreference: SpreadPreference.AUTO });
};

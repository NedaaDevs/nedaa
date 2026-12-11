import { EnginePageSize } from "@/enums/quranReader";

// The page sizes in the order a reader sees them, and each one's locale key.
export const ENGINE_PAGE_SIZES = [EnginePageSize.WHOLE, EnginePageSize.LARGER] as const;

export const ENGINE_PAGE_SIZE_LABEL = {
  [EnginePageSize.WHOLE]: "quran.engine.pageSize.whole",
  [EnginePageSize.LARGER]: "quran.engine.pageSize.larger",
} as const satisfies Record<EnginePageSize, string>;

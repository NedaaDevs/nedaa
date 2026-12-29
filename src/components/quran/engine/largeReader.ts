import type { ComponentProps } from "react";

import type EnginePage from "@/components/quran/engine/EnginePage";
import type { AyahJump } from "@/components/quran/engine/sheet/pagePress";
import type { ReaderView } from "@/enums/quranReader";
import type { Frame } from "@/hooks/useMeasuredFrame";
import type { AyahRef } from "@/utils/mushafAddress";

/** An ayah and the page it is on. */
export type PageAyah = { page: number; ayah: AyahRef };

/** What the larger-text page and the larger-text list both take. */
export type LargeReaderProps = Pick<
  ComponentProps<typeof EnginePage>,
  "colors" | "dress" | "version" | "tone" | "scheme" | "onTap" | "onPressOpen"
> & {
  page: number;
  // The text step the pages are drawn at, above 0.
  step: number;
  frame: Frame;
  pageUri: (page: number) => string;
  wordsUri: (page: number) => string;
  view?: ReaderView;
  // The pages move to keep the recited line in view.
  follows: boolean;
  /** Changes with each jump, so a jump to the page in view lands again. */
  landing?: number;
  landOn?: PageAyah | null;
  onPageChange: (page: number) => void;
  onAyahJump: (jump: AyahJump) => void;
  onFooterTurn?: (page: number) => void;
};

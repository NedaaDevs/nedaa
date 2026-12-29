import { createContext } from "react";

import type { AyahRef } from "@/utils/mushafAddress";
import type { RecitedWord } from "@/utils/recitationFollow";

export type TextRecitation = {
  // The recited ayah, null for none.
  ayah: AyahRef | null;
  // The recited word, null where the whole ayah is marked.
  word: RecitedWord | null;
  // True while the text moves to keep the recited line on screen.
  follows: boolean;
};

/** The recitation a text page marks; null where the 2.x read-along decides. */
export const TextRecitationContext = createContext<TextRecitation | null>(null);

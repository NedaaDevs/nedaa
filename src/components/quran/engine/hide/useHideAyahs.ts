import { createContext, useReducer, useRef } from "react";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { useHideAyahsHintStore } from "@/stores/hideAyahsHint";
import { HIDE_ACTION, hideReducer, type HideState, type PageWord } from "@/utils/hideAyahs";
import type { AyahRef } from "@/utils/mushafAddress";

export type HideAyahs = {
  state: HideState;
  hiding: boolean;
  start: (from: AyahRef) => void;
  nextWord: () => void;
  nextAyah: () => void;
  showAll: () => void;
  // Each page tells the reader its words once the engine has read them.
  setWords: (page: number, words: readonly PageWord[]) => void;
};

// The reader's Hide ayahs, for its pages; none outside the engine reader.
export const HideAyahsContext = createContext<HideAyahs | null>(null);

// Hide ayahs for this visit to the reader; `shown` are the pages in view.
export const useHideAyahs = (shown: readonly number[]): HideAyahs => {
  const { t } = useTranslation();
  const [state, dispatch] = useReducer(hideReducer, null);
  const words = useRef(new Map<number, readonly PageWord[]>());

  const start = (from: AyahRef) => {
    dispatch({ type: HIDE_ACTION.START, from });
    // Shown once, and only once the stored mark says it is still owed.
    const hint = useHideAyahsHintStore;
    if (!hint.persist.hasHydrated() || hint.getState().hintSeen) return;
    MessageToast.showInfo(t("quran.hideAyahs.hint"));
    hint.getState().markHintSeen();
  };

  return {
    state,
    hiding: state !== null,
    start,
    nextWord: () =>
      dispatch({
        type: HIDE_ACTION.NEXT_WORD,
        words: shown.flatMap((page) => words.current.get(page) ?? []),
      }),
    nextAyah: () => dispatch({ type: HIDE_ACTION.NEXT_AYAH }),
    showAll: () => dispatch({ type: HIDE_ACTION.SHOW_ALL }),
    setWords: (page, list) => {
      words.current.set(page, list);
    },
  };
};

import { createContext, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { useHideAyahsHintStore } from "@/stores/hideAyahsHint";
import {
  firstHidden,
  HIDE_ACTION,
  hiddenInView,
  hideReducer,
  type HideAction,
  type HideState,
  type PageWord,
} from "@/utils/hideAyahs";
import type { AyahRef } from "@/utils/mushafAddress";
import { formatNumberToLocale } from "@/utils/number";

export type HideAyahs = {
  state: HideState;
  hiding: boolean;
  // Every word on the pages in view shows, though hiding goes on past them.
  shownHere: boolean;
  // What the last step showed, by number, for a screen reader; never the text.
  said: string | null;
  start: (from: AyahRef) => void;
  nextWord: () => void;
  nextAyah: () => void;
  showAll: () => void;
  // Each page tells the reader its words once the engine has read them.
  setWords: (page: number, words: readonly PageWord[]) => void;
};

// The reader's Hide ayahs, for its pages; none outside the engine reader.
export const HideAyahsContext = createContext<HideAyahs | null>(null);

type Step = typeof HIDE_ACTION.NEXT_WORD | typeof HIDE_ACTION.NEXT_AYAH;

// Hide ayahs for this visit to the reader; `shown` are the pages in view.
export const useHideAyahs = (shown: readonly number[]): HideAyahs => {
  const { t } = useTranslation();
  const [state, setState] = useState<HideState>(null);
  // The latest state, so presses before a re-render build on each other.
  const latest = useRef<HideState>(null);
  const apply = (action: HideAction) => {
    const next = hideReducer(latest.current, action);
    if (next === latest.current) return false;
    latest.current = next;
    setState(next);
    return true;
  };
  const [words, setWordMap] = useState<ReadonlyMap<number, readonly PageWord[]>>(new Map());
  const [said, setSaid] = useState<string | null>(null);
  const inView = shown.flatMap((page) => words.get(page) ?? []);
  const reported = shown.every((page) => words.has(page));

  const start = (from: AyahRef) => {
    setSaid(null);
    apply({ type: HIDE_ACTION.START, from });
    // Shown once, and only once the stored mark says it is still owed.
    const hint = useHideAyahsHintStore;
    if (!hint.persist.hasHydrated() || hint.getState().hintSeen) return;
    MessageToast.showInfo(t("quran.hideAyahs.hint"));
    hint.getState().markHintSeen();
  };

  // One step, said aloud; none until every page in view has its words.
  const step = (type: Step) => {
    if (!reported) return;
    const showing = firstHidden(latest.current, inView);
    if (!showing || !apply({ type, words: inView })) return;
    const next = latest.current;
    const ayah = formatNumberToLocale(String(showing.ayah));
    if (!hiddenInView(next, inView)) setSaid(t("a11y.quran.hideAllShownHere"));
    else if (type === HIDE_ACTION.NEXT_AYAH) setSaid(t("a11y.quran.hideAyahShown", { ayah }));
    else
      setSaid(
        t("a11y.quran.hideWordShown", { ayah, word: formatNumberToLocale(String(showing.word)) })
      );
  };

  return {
    state,
    hiding: state !== null,
    shownHere: state !== null && reported && !hiddenInView(state, inView),
    said,
    start,
    nextWord: () => step(HIDE_ACTION.NEXT_WORD),
    nextAyah: () => step(HIDE_ACTION.NEXT_AYAH),
    showAll: () => {
      apply({ type: HIDE_ACTION.SHOW_ALL });
      setWordMap(new Map());
      setSaid(null);
    },
    setWords: (page, list) => setWordMap((prev) => new Map(prev).set(page, list)),
  };
};

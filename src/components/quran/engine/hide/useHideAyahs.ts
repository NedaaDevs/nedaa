import { createContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { HIDE_ACTION } from "@/enums/quranReader";
import { useHideAyahsHintStore } from "@/stores/hideAyahsHint";
import {
  firstHidden,
  hiddenInView,
  hideReducer,
  type HideAction,
  type HideState,
  type PageWord,
} from "@/utils/hideAyahs";
import type { AyahRef } from "@/utils/mushafAddress";
import { formatNumberToLocale } from "@/utils/number";
import { useSteady } from "@/hooks/useSteady";

export type HideAyahs = {
  state: HideState;
  hiding: boolean;
  // Every word on the pages in view shows, though hiding goes on past them.
  shownHere: boolean;
  // What the last step showed, by number, for a screen reader; never the
  // text. The count goes up with each line, so a line said again is new.
  said: { text: string; count: number } | null;
  start: (from: AyahRef) => void;
  nextWord: () => void;
  nextAyah: () => void;
  showAll: () => void;
  // Each page tells the reader its words once the engine has read them.
  setWords: (page: number, words: readonly PageWord[]) => void;
  // A page whose read failed stays covered, so nothing counts it as shown.
  setReadFailed: (page: number) => void;
  // A page that leaves takes its words back, so a remount waits for its read.
  clearWords: (page: number) => void;
};

// The reader's Hide ayahs, for its pages; none outside the engine reader.
export const HideAyahsContext = createContext<HideAyahs | null>(null);

type Step = typeof HIDE_ACTION.NEXT_WORD | typeof HIDE_ACTION.NEXT_AYAH;

// Hide ayahs for this visit; `shown` are the pages in view, and `allowed`
// is whether the reader draws Full's engine pages, the only place it hides.
export const useHideAyahs = (shown: readonly number[], allowed = true): HideAyahs => {
  const { t } = useTranslation();
  const [stored, setState] = useState<HideState>(null);
  // Off at once in another view, so nothing ends it from render.
  const state = allowed ? stored : null;
  // The latest state, so presses before a re-render build on each other.
  const latest = useRef<HideState>(null);
  const apply = (action: HideAction) => {
    if (!allowed) return false;
    const next = hideReducer(latest.current, action);
    if (next === latest.current) return false;
    latest.current = next;
    setState(next);
    return true;
  };
  // Each page's words for its current load; null where its read failed.
  const [words, setWordMap] = useState<ReadonlyMap<number, readonly PageWord[] | null>>(new Map());
  const [said, setSaid] = useState<HideAyahs["said"]>(null);
  const saidCount = useRef(0);
  const say = (text: string) => setSaid({ text, count: ++saidCount.current });
  // Leaving Full's pages ends the hiding, so it does not return with them.
  useEffect(() => {
    if (!allowed) return;
    return () => {
      latest.current = null;
      setState(null);
      setWordMap(new Map());
      setSaid(null);
    };
  }, [allowed]);
  const inView = shown.flatMap((page) => words.get(page) ?? []);
  const reported = shown.every((page) => words.has(page));
  const covered = shown.some((page) => words.get(page) === null);

  // Steady, so the pages that read the context redraw only when the hiding does.
  const start = useSteady((from: AyahRef) => {
    setSaid(null);
    apply({ type: HIDE_ACTION.START, from });
    // Shown once, and only once the stored mark says it is still owed.
    const hint = useHideAyahsHintStore;
    if (!hint.persist.hasHydrated() || hint.getState().hintSeen) return;
    MessageToast.showInfo(t("quran.hideAyahs.hint"));
    hint.getState().markHintSeen();
  });

  // One step, said aloud; none until every page in view has its words.
  const step = (type: Step) => {
    if (!reported) return;
    const showing = firstHidden(latest.current, inView);
    // Only a page that failed to load still hides words, so none can show.
    if (!showing && covered) say(t("a11y.quran.hidePageNotLoaded"));
    if (!showing || !apply({ type, words: inView })) return;
    const next = latest.current;
    const ayah = formatNumberToLocale(String(showing.ayah));
    if (!covered && !hiddenInView(next, inView)) say(t("a11y.quran.hideAllShownHere"));
    else if (type === HIDE_ACTION.NEXT_AYAH) say(t("a11y.quran.hideAyahShown", { ayah }));
    else
      say(
        t("a11y.quran.hideWordShown", { ayah, word: formatNumberToLocale(String(showing.word)) })
      );
  };

  const nextWord = useSteady(() => step(HIDE_ACTION.NEXT_WORD));
  const nextAyah = useSteady(() => step(HIDE_ACTION.NEXT_AYAH));

  // These touch only the setters and the ref, so they are made once.
  const [kept] = useState(() => {
    const setWords: HideAyahs["setWords"] = (page, list) =>
      setWordMap((prev) => new Map(prev).set(page, list));
    const setReadFailed: HideAyahs["setReadFailed"] = (page) =>
      setWordMap((prev) => new Map(prev).set(page, null));
    const clearWords: HideAyahs["clearWords"] = (page) =>
      setWordMap((prev) => {
        if (!prev.has(page)) return prev;
        const next = new Map(prev);
        next.delete(page);
        return next;
      });
    const showAll = () => {
      latest.current = null;
      setState(null);
      setWordMap(new Map());
      setSaid(null);
    };
    return { setWords, setReadFailed, clearWords, showAll };
  });
  const shownHere = state !== null && reported && !covered && !hiddenInView(state, inView);

  // One value while the hiding stays the same, so the pages that read it do
  // not redraw with every render of the reader.
  return useMemo(
    () => ({ state, hiding: state !== null, shownHere, said, start, nextWord, nextAyah, ...kept }),
    [state, shownHere, said, start, nextWord, nextAyah, kept]
  );
};

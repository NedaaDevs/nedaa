import { DECORATION, type Mask, type QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import {
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type RefObject,
} from "react";

import { HideAyahsContext } from "@/components/quran/engine/hide/useHideAyahs";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { AppLogger } from "@/utils/appLogger";
import type { EngineThemeColors } from "@/utils/engineTheme";
import {
  ayahHidden,
  coveredAyahs,
  coveredMask,
  hiddenWordColor,
  hideMask,
  type HideState,
  type PageWord,
} from "@/utils/hideAyahs";
import type { AyahRef } from "@/utils/mushafAddress";

const log = AppLogger.create("quran-engine");

// What a page read: its words, and the last word of each ayah ending on it.
type PageRead = { words: readonly PageWord[]; ends: ReadonlyMap<string, number> };

const ayahKey = ({ surah, ayah }: AyahRef) => `${surah}:${ayah}`;

// An ayah's end mark is printed on the page where its last word is; with
// no marks read, no ayah here has a known end.
const readPage = async (api: QvpPageViewHandle): Promise<PageRead> => {
  const [found, decorations] = await Promise.all([api.words(), api.decorations().catch(() => [])]);
  const words = found.map(({ index, surah, ayah, word }) => ({ index, surah, ayah, word }));
  const ending = new Set(
    decorations.flatMap((d) => (d.decoration === DECORATION.AYAH_MARK ? [ayahKey(d)] : []))
  );
  const ends = new Map<string, number>();
  for (const w of words) {
    const key = ayahKey(w);
    if (ending.has(key)) ends.set(key, Math.max(ends.get(key) ?? 0, w.word));
  }
  return { words, ends };
};

// A page's words, its mask, and the tap that shows its next hidden word.
export const usePageHide = ({
  page,
  viewRef,
  loadedPage,
  loads,
  colors,
}: {
  page: number;
  viewRef: RefObject<QvpPageViewHandle | null>;
  loadedPage: number | null;
  loads: number;
  colors: EngineThemeColors;
}): {
  mask: Mask | null;
  state: HideState;
  // Whether an ayah still has a hidden word, by its real last word here.
  ayahHidden: (ref: AyahRef) => boolean;
  // Whether an ayah has a hidden word on this page.
  covered: (ref: AyahRef) => boolean;
  nextWord?: () => void;
} => {
  const hide = use(HideAyahsContext);
  const hiding = hide?.hiding ?? false;
  // Null until the engine answers; a failed read has no words to go by.
  const [read, setRead] = useState<PageRead | null>(null);
  const [failed, setFailed] = useState(false);
  const report = useEffectEvent((list: readonly PageWord[]) => hide?.setWords(page, list));
  const reportFailed = useEffectEvent(() => hide?.setReadFailed(page));
  const takeBack = useEffectEvent(() => hide?.clearWords(page));

  useEffect(() => {
    const api = viewRef.current;
    if (!hiding || loadedPage !== page || !api) return;
    let live = true;
    readPage(api)
      .then((found) => {
        if (!live) return;
        setRead(found);
        setFailed(false);
        report(found.words);
      })
      .catch((error: unknown) => {
        log.w("Hide", `No words on page ${page}: ${String(error)}`);
        if (!live) return;
        // The steps go on past it; its text stays under bars.
        setFailed(true);
        reportFailed();
      });
    return () => {
      live = false;
      // Its next load reads again before a step counts on it.
      takeBack();
    };
  }, [hiding, loadedPage, loads, page, viewRef]);

  const state = hide?.state ?? null;
  const known = read && !failed ? read : null;
  const hiddenAyah = useCallback(
    (ref: AyahRef) => ayahHidden(state, ref, known?.ends.get(ayahKey(ref))),
    [state, known]
  );
  const shape = !hide
    ? null
    : known
      ? hideMask(state, known.words)
      : coveredMask(state, getEnginePageIndex()?.ayahsOn(page).at(-1) ?? null);
  const whole = shape !== null;
  const coveredHere = useMemo(
    () => (known ? coveredAyahs(state, known.words) : null),
    [state, known]
  );
  // Before its words are read, an ayah is covered when the whole page is.
  const covered = useCallback(
    (ref: AyahRef) => (coveredHere ? coveredHere.has(ayahKey(ref)) : whole),
    [coveredHere, whole]
  );
  if (!shape || !hide) return { mask: null, state, ayahHidden: hiddenAyah, covered };
  return {
    mask: { ...shape, blockColor: hiddenWordColor(colors) },
    state,
    ayahHidden: hiddenAyah,
    covered,
    nextWord: hide.nextWord,
  };
};

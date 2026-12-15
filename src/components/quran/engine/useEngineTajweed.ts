import type { QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { useEffect, useMemo, useState, useSyncExternalStore, type RefObject } from "react";

import { useTajweedColours } from "@/hooks/useTajweedColours";
import { EngineData } from "@/services/quran-engine/engineData";
import { AppLogger } from "@/utils/appLogger";
import {
  placeTajweed,
  tajweedPaletteFor,
  tajweedStyles,
  type PlacedTajweed,
} from "@/utils/engineTajweed";
import type { EngineLook } from "@/utils/engineTheme";

const log = AppLogger.create("quran-engine");

const installedVersion = () => EngineData.snapshot().dataVersion;

// Placed entries by letter layer URI, which names the version and the page;
// the last few pages stay, so a revisit or a new tone reads nothing again.
const PLACED_PAGES_KEPT = 6;
const placedByLayer = new Map<string, PlacedTajweed[]>();
const keepPlaced = (uri: string, placed: PlacedTajweed[]) => {
  if (placedByLayer.size >= PLACED_PAGES_KEPT) {
    const oldest = placedByLayer.keys().next();
    if (!oldest.done) placedByLayer.delete(oldest.value);
  }
  placedByLayer.set(uri, placed);
};

type EngineTajweedInput = EngineLook & {
  page: number;
  viewRef: RefObject<QvpPageViewHandle | null>;
  // The page the view has loaded; rules wait for its words.
  loadedPage: number | null;
};

// The letter layer and the colour rules a page draws its tajweed with.
export const useEngineTajweed = ({
  page,
  viewRef,
  loadedPage,
  tone,
  scheme,
}: EngineTajweedInput) => {
  const { on } = useTajweedColours();
  // A new data version moves the page's files to another folder.
  const dataVersion = useSyncExternalStore(EngineData.subscribe, installedVersion);
  const lettersUri = useMemo(
    () => (on && dataVersion ? EngineData.lettersUri(page) : undefined),
    [on, page, dataVersion]
  );
  const [placed, setPlaced] = useState<{ uri: string; placed: PlacedTajweed[] } | null>(null);

  useEffect(() => {
    const api = viewRef.current;
    if (!lettersUri || loadedPage !== page || !api) return;
    let live = true;
    // The prop attaches at load; a layer set after the page loaded is
    // attached here. The engine refuses a bad file or another page's layer.
    const place = async (): Promise<PlacedTajweed[] | null> => {
      const taken = (await api.hasLetters()) || (await api.attachLetters(lettersUri));
      if (!taken) {
        log.w("Tajweed", `Letter layer refused on page ${page}`);
        return null;
      }
      const kept = placedByLayer.get(lettersUri);
      if (kept) return kept;
      const words = await api.words();
      const index = new Map(words.map((w) => [w.wordKey, w.index]));
      const next = placeTajweed(EngineData.tajweedEntries(page), (key) => index.get(key));
      keepPlaced(lettersUri, next);
      return next;
    };
    place()
      .then((next) => {
        if (live && next) setPlaced({ uri: lettersUri, placed: next });
      })
      .catch((error: unknown) =>
        log.w("Tajweed", `Rules not built on page ${page}: ${String(error)}`)
      );
    return () => {
      live = false;
    };
  }, [lettersUri, loadedPage, page, viewRef]);

  const current = lettersUri && placed?.uri === lettersUri ? placed.placed : undefined;
  const styles = useMemo(
    () => current && tajweedStyles(current, tajweedPaletteFor({ tone, scheme })),
    [current, tone, scheme]
  );
  // Whether at least one rule colour is drawn on this page.
  const drawn = Boolean(styles?.length);
  return { lettersUri, styles, drawn };
};

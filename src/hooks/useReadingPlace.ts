import { useEffect, useState } from "react";

import { BACK_PILL_MS, PLACE_DWELL_MS } from "@/constants/QuranEngine";
import type { MushafVersion } from "@/enums/quran";
import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import type { AyahRef, PageIndex } from "@/utils/mushafAddress";
import { isPersistUnreadable } from "@/utils/persistRead";
import { initialEngineAyah } from "@/utils/readingPlace";
import { firstAyahShown, shownPagesOf } from "@/utils/recitationFollow";

const DEFAULT_PAGE = useQuranStore.getInitialState().currentPage;

type PlaceInputs = {
  // The engine page in hand.
  page: number;
  spread: boolean;
  index: PageIndex | null;
  version: MushafVersion;
  // The page 2.x saved for the reader's edition.
  lastReadPage: number;
  // The stored page in hand, and the one the reader's last turn saved; a
  // stored page that no turn saved is an arrival by a jump or an open.
  storedPage: number;
  turnedTo: number | null;
  // A screen reader keeps the offer until the reader turns or dismisses it.
  screenReader?: boolean;
};

export type PlaceOffer = AyahRef & { page: number };

type ReadingPlace = {
  // The saved place, offered for a while after the reader arrives elsewhere.
  offer: PlaceOffer | null;
  dismiss: () => void;
};

const savedOn = (place: AyahRef | null, index: PageIndex): PlaceOffer | null => {
  const page = place && index.pageOf(place.surah, place.ayah);
  return place && page ? { ...place, page } : null;
};

// Keeps the reader's place: read once from the 2.x page, saved after a stay on
// a page, and offered back when the reader opens or jumps somewhere else.
export const useReadingPlace = ({
  page,
  spread,
  index,
  version,
  lastReadPage,
  storedPage,
  turnedTo,
  screenReader = false,
}: PlaceInputs): ReadingPlace => {
  const lastRead = useQuranReaderStore((s) => s.lastRead);
  const saveLastRead = useQuranReaderStore((s) => s.saveLastRead);
  const adoptMappedPlace = useQuranReaderStore((s) => s.adoptMappedPlace);

  // Until the Quran store's record is read, its page is the default 1. After a
  // failed read there is no 2.x page to map, and a stay on page 1 saves only if
  // the reader turned to it; a jump there looks the same as the default.
  const pageLoaded = usePersistHydrated(useQuranStore.persist);
  const onDefaultPage = storedPage === DEFAULT_PAGE && turnedTo === null;
  useEffect(() => {
    if (!pageLoaded || !index || lastRead || isPersistUnreadable(useQuranStore.persist)) return;
    adoptMappedPlace(initialEngineAyah({ lastRead, lastReadPage, currentVersion: version, index }));
  }, [pageLoaded, index, lastRead, lastReadPage, version, adoptMappedPlace]);

  const shown = shownPagesOf(page, spread);
  const saved = index ? savedOn(lastRead, index) : null;
  const savedInView = saved !== null && shown.includes(saved.page);

  // Each arrival elsewhere offers the place saved before it.
  const [offer, setOffer] = useState<PlaceOffer | null>(null);
  const [arrival, setArrival] = useState<{ at: number; ready: boolean } | null>(null);
  const ready = index !== null;
  if (arrival?.at !== storedPage || arrival.ready !== ready) {
    setArrival({ at: storedPage, ready });
    if (ready && storedPage !== turnedTo) setOffer(savedInView ? null : saved);
  }

  // The saved ayah stays while its page is in view; another page saves its
  // first ayah once the reader has stayed on it.
  // The stay waits out the offer, so the pill offers the place it saved.
  // A screen reader's offer has no end, so the stay waits the pill's time.
  const offered = offer !== null;
  const stay = offered ? (screenReader ? BACK_PILL_MS + PLACE_DWELL_MS : null) : PLACE_DWELL_MS;
  useEffect(() => {
    if (!pageLoaded || !index || savedInView || stay === null) return;
    if (onDefaultPage && isPersistUnreadable(useQuranStore.persist)) return;
    const timer = setTimeout(() => {
      const first = firstAyahShown(index, page, spread);
      if (first) saveLastRead(first);
    }, stay);
    return () => clearTimeout(timer);
  }, [pageLoaded, onDefaultPage, index, page, spread, savedInView, stay, saveLastRead]);
  useEffect(() => {
    if (!offer || screenReader) return;
    const timer = setTimeout(() => setOffer(null), BACK_PILL_MS);
    return () => clearTimeout(timer);
  }, [offer, screenReader]);

  return { offer, dismiss: () => setOffer(null) };
};

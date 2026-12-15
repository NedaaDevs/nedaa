import { useEffect, useState } from "react";

import { BACK_PILL_MS, PLACE_DWELL_MS } from "@/constants/QuranEngine";
import type { MushafVersion } from "@/enums/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import type { AyahRef, PageIndex } from "@/utils/mushafAddress";
import { initialEngineAyah } from "@/utils/readingPlace";
import { firstAyahShown, shownPagesOf } from "@/utils/recitationFollow";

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
}: PlaceInputs): ReadingPlace => {
  const lastRead = useQuranReaderStore((s) => s.lastRead);
  const saveLastRead = useQuranReaderStore((s) => s.saveLastRead);
  const adoptMappedPlace = useQuranReaderStore((s) => s.adoptMappedPlace);

  useEffect(() => {
    if (index && !lastRead) {
      adoptMappedPlace(
        initialEngineAyah({ lastRead, lastReadPage, currentVersion: version, index })
      );
    }
  }, [index, lastRead, lastReadPage, version, adoptMappedPlace]);

  // The saved ayah stays while its page is in view; another page saves its
  // first ayah once the reader has stayed on it.
  const shown = shownPagesOf(page, spread);
  const saved = index ? savedOn(lastRead, index) : null;
  const savedInView = saved !== null && shown.includes(saved.page);
  useEffect(() => {
    if (!index || savedInView) return;
    const timer = setTimeout(() => {
      const first = firstAyahShown(index, page, spread);
      if (first) saveLastRead(first);
    }, PLACE_DWELL_MS);
    return () => clearTimeout(timer);
  }, [index, page, spread, savedInView, saveLastRead]);

  // Each arrival takes the place saved before it, so a later save on the new
  // page leaves the offer as it was.
  const [offer, setOffer] = useState<PlaceOffer | null>(null);
  const [arrival, setArrival] = useState<{ at: number; ready: boolean } | null>(null);
  const ready = index !== null;
  if (arrival?.at !== storedPage || arrival.ready !== ready) {
    setArrival({ at: storedPage, ready });
    if (ready && storedPage !== turnedTo) setOffer(savedInView ? null : saved);
  }
  useEffect(() => {
    if (!offer) return;
    const timer = setTimeout(() => setOffer(null), BACK_PILL_MS);
    return () => clearTimeout(timer);
  }, [offer]);

  return { offer, dismiss: () => setOffer(null) };
};

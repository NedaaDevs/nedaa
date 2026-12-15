import type { MushafVersion } from "@/enums/quran";
import { resolveStoredPage, type AyahRef, type PageIndex } from "@/utils/mushafAddress";

const FIRST_AYAH: AyahRef = { surah: 1, ayah: 1 };

type InitialPlaceInputs = {
  lastRead: AyahRef | null;
  // The page 2.x saved for the reader's edition.
  lastReadPage: number;
  currentVersion: MushafVersion;
  index: PageIndex;
};

// The reading place: the saved ayah, else the 2.x page's first ayah.
export const initialEngineAyah = ({
  lastRead,
  lastReadPage,
  currentVersion,
  index,
}: InitialPlaceInputs): AyahRef => {
  if (lastRead) return lastRead;
  const resolved = resolveStoredPage(index, lastReadPage, currentVersion);
  return resolved ? { surah: resolved.surah, ayah: resolved.ayah } : FIRST_AYAH;
};

// The note on the 1405 pages, for readers of V1's own pages who have not
// seen it; a default V1 with no pages read quran.db's text pages.
export const shows1405Note = ({ readV1Pages, seen }: { readV1Pages: boolean; seen: boolean }) =>
  readV1Pages && !seen;

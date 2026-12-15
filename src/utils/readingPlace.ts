import { MushafVersion } from "@/enums/quran";
import { resolveStoredPage, type AyahRef, type PageIndex } from "@/utils/mushafAddress";

const FIRST_AYAH: AyahRef = { surah: 1, ayah: 1 };

type InitialPlaceInputs = {
  lastRead: AyahRef | null;
  // The page 2.x saved for the reader's edition.
  lastReadPage: number;
  currentVersion: MushafVersion;
  index: PageIndex;
};

// The ayah the engine reader opens at: the saved place, else the first ayah
// the 2.x stored page prints in the reader's edition.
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

// The note on the 1405 pages, for V1 readers who have not seen it.
export const shows1405Note = ({ version, seen }: { version: MushafVersion; seen: boolean }) =>
  version === MushafVersion.V1 && !seen;

import { ReaderViewMode } from "@/enums/quran";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { engineOn } from "@/services/quran-engine/engineSupport";
import { useQuranStore } from "@/stores/quran";
import { type AyahRef, storedPageFor } from "@/utils/mushafAddress";

// Opens the reader at a stored page, on an engine page when one is known.
export type OpenPage = (page: number, enginePage?: number) => void;

// Opens an ayah at the stored page its record carries, which Classic reads,
// and on the engine page that prints it, now or once the index is read.
export const openAtAyah = (open: OpenPage, at: AyahRef & { page: number }) => {
  const enginePage = getEnginePageIndex()?.pageOf(at.surah, at.ayah) ?? undefined;
  open(at.page, enginePage);
  if (enginePage === undefined) useQuranStore.getState().awaitEnginePage(at);
};

// Opens a page by its printed number. The page view counts the engine's own
// pages; Classic and the text view count the saved edition's.
export const openPageNumber = (open: OpenPage, page: number) => {
  const { currentVersion, readerMode } = useQuranStore.getState();
  const index = getEnginePageIndex();
  const ownPages = engineOn() && readerMode !== ReaderViewMode.TEXT;
  if (index && ownPages) open(storedPageFor(index, page, currentVersion), page);
  else open(page);
};

import { EngineMushaf } from "@/enums/quranReader";

// The print the reader's pages come from now. EngineData sets it; a saved page
// number is stamped with it, for the prints break some pages differently.
let shown: EngineMushaf = EngineMushaf.MADINAH_1441;

export const getShownMushaf = (): EngineMushaf => shown;
export const setShownMushaf = (mushaf: EngineMushaf): void => {
  shown = mushaf;
};

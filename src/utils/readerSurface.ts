import { MushafVersion } from "@/enums/quran";
import { ReaderSurface } from "@/enums/quranReader";

export type ReaderSurfaceInput = {
  engineEnabled: boolean;
  engineInstalled: boolean;
  currentVersion: MushafVersion;
  legacyInstalled: boolean;
};

// V2 and V4 readers keep their images until the engine data is installed;
// V1 and new readers read text meanwhile.
export const selectReaderSurface = ({
  engineEnabled,
  engineInstalled,
  currentVersion,
  legacyInstalled,
}: ReaderSurfaceInput): ReaderSurface => {
  if (!engineEnabled) return ReaderSurface.LEGACY;
  if (engineInstalled) return ReaderSurface.ENGINE;
  if (legacyInstalled && currentVersion !== MushafVersion.V1) return ReaderSurface.LEGACY;
  return ReaderSurface.ENGINE_TEXT;
};

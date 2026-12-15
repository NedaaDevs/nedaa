import { ReaderSurface } from "@/enums/quranReader";

export type ReaderSurfaceInput = {
  engineEnabled: boolean;
  engineInstalled: boolean;
  legacyInstalled: boolean;
};

// A reader with an edition's images keeps them until the engine data is
// installed; a reader without them reads text meanwhile.
export const selectReaderSurface = ({
  engineEnabled,
  engineInstalled,
  legacyInstalled,
}: ReaderSurfaceInput): ReaderSurface => {
  if (!engineEnabled) return ReaderSurface.LEGACY;
  if (engineInstalled) return ReaderSurface.ENGINE;
  if (legacyInstalled) return ReaderSurface.LEGACY;
  return ReaderSurface.ENGINE_TEXT;
};

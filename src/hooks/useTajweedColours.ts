import { MushafVersion } from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";

// Tajweed colours start on for a reader of the tajweed edition, off otherwise.
export const useTajweedColours = () => {
  const picked = useQuranReaderStore((s) => s.tajweedColours);
  const version = useQuranStore((s) => s.currentVersion);
  const setOn = useQuranReaderStore((s) => s.setTajweedColours);
  return { on: picked ?? version === MushafVersion.V4, setOn };
};

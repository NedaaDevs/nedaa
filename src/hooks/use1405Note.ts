import { useEffect, useState } from "react";

import type { MushafVersion } from "@/enums/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { shows1405Note } from "@/utils/readingPlace";

// The 1405 note, opened once when the engine pages first show; opening it
// marks it seen, so it never opens on a later launch.
export const use1405Note = (active: boolean, version: MushafVersion) => {
  const seen = useQuranReaderStore((s) => s.note1405Seen);
  const see = useQuranReaderStore((s) => s.see1405Note);
  const [open, setOpen] = useState(false);
  const opens = active && !open && shows1405Note({ version, seen });
  if (opens) setOpen(true);
  useEffect(() => {
    if (open) see();
  }, [open, see]);
  return { open, close: () => setOpen(false) };
};

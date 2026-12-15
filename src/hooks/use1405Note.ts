import { useEffect, useState } from "react";

import { useQuranReaderStore } from "@/stores/quranReader";
import { shows1405Note } from "@/utils/readingPlace";

// The 1405 note, opened once when the engine pages first show to a reader of
// V1's pages; opening it marks it seen, so a later launch never opens it.
export const use1405Note = (active: boolean, readV1Pages: boolean) => {
  const seen = useQuranReaderStore((s) => s.note1405Seen);
  const see = useQuranReaderStore((s) => s.see1405Note);
  const [open, setOpen] = useState(false);
  const opens = active && !open && shows1405Note({ readV1Pages, seen });
  if (opens) setOpen(true);
  useEffect(() => {
    if (open) see();
  }, [open, see]);
  return { open, close: () => setOpen(false) };
};

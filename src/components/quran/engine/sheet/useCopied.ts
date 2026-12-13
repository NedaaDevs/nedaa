import { useEffect, useState } from "react";

// How long Copy shows that it copied.
export const COPIED_MS = 1600;

// Copy's moment of "Copied": a second copy restarts it.
export const useCopied = () => {
  // Counts copies, so a second Copy restarts the moment; 0 shows Copy.
  const [copies, setCopies] = useState(0);

  // The timer goes with the sheet, so a closed sheet sets no state.
  useEffect(() => {
    if (copies === 0) return;
    const timer = setTimeout(() => setCopies(0), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copies]);

  // A refused or failed write shows and says nothing.
  const copyWith = async (copy: () => Promise<boolean>) => {
    const copiedIt = await copy().catch(() => false);
    if (copiedIt) setCopies((n) => n + 1);
  };

  return { copied: copies > 0, copyWith };
};

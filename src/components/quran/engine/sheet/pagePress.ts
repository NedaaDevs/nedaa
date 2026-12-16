import type { AyahRef } from "@/utils/mushafAddress";

export const PAGE_PRESS = { AYAH: "ayah", SURAH: "surah" } as const;

// The pressed ayah, and the word as printed when the press landed on its ink.
export type AyahPress = AyahRef & { word: string | null };

// A jump from the ayah a sheet opened on to another, and the engine page of that one.
export type AyahJump = { from: AyahRef; to: AyahRef; page: number };

// What a long-press on an engine page found.
export type PagePress =
  ({ kind: typeof PAGE_PRESS.AYAH } & AyahPress) | { kind: typeof PAGE_PRESS.SURAH; surah: number };

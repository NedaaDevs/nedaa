import { withPersistReadLog } from "@/utils/persistRead";
import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, persist } from "zustand/middleware";

import { QURAN_BOOKMARKS_STORE_KEY } from "@/constants/DB";
import { BookmarkColor } from "@/enums/quran";

export interface Bookmark {
  surah: number;
  ayah: number;
  page: number;
  color: BookmarkColor;
  createdAt: number;
}

// What one change did: the ribbon it set and the ribbons it took off.
export interface BookmarkChange {
  placed: Bookmark | null;
  displaced: Bookmark[];
}

const sameAyah = (a: Bookmark, b: Bookmark) => a.surah === b.surah && a.ayah === b.ayah;
// One colour marks one ayah, and one ayah holds one ribbon.
const clashes = (a: Bookmark, b: Bookmark) => a.color === b.color || sameAyah(a, b);
const sameRibbon = (a: Bookmark, b: Bookmark) =>
  a.color === b.color && sameAyah(a, b) && a.createdAt === b.createdAt;

// Whether the ribbons an undo would touch are still the ones this change left.
const stillAsLeft = (bookmarks: readonly Bookmark[], { placed, displaced }: BookmarkChange) => {
  const touched = bookmarks.filter(
    (b) => (placed && clashes(b, placed)) || displaced.some((d) => clashes(b, d))
  );
  return placed ? touched.length === 1 && sameRibbon(touched[0], placed) : touched.length === 0;
};

interface BookmarkState {
  bookmarks: Bookmark[];
  // Per-ribbon custom names (e.g. "Revision"). Absent → fall back to the colour's
  // default name. The name follows the ribbon as it moves between ayahs.
  labels: Partial<Record<BookmarkColor, string>>;
  // Each of the 4 ribbon colours is a single mushaf-wide slot, and an ayah holds
  // at most one ribbon. Setting a colour moves that ribbon off any other ayah and
  // replaces whatever ribbon was on this one — the palette itself is the cap.
  setBookmark: (surah: number, ayah: number, page: number, color: BookmarkColor) => BookmarkChange;
  removeBookmark: (surah: number, ayah: number) => BookmarkChange;
  // Takes the change's ribbon off and puts back the ribbons it took off, only
  // while no later change touched them. Returns whether it did.
  undoBookmarkChange: (change: BookmarkChange) => boolean;
  setLabel: (color: BookmarkColor, name: string) => void;
}

export const useBookmarkStore = create<BookmarkState>()(
  persist(
    (set, get) => ({
      bookmarks: [],
      labels: {},

      setBookmark: (surah, ayah, page, color) => {
        const placed = { surah, ayah, page, color, createdAt: Date.now() };
        const displaced = get().bookmarks.filter((b) => clashes(b, placed));
        set((prev) => ({
          bookmarks: [...prev.bookmarks.filter((b) => !clashes(b, placed)), placed],
        }));
        return { placed, displaced };
      },

      removeBookmark: (surah, ayah) => {
        const here = (b: Bookmark) => b.surah === surah && b.ayah === ayah;
        const displaced = get().bookmarks.filter(here);
        set((prev) => ({ bookmarks: prev.bookmarks.filter((b) => !here(b)) }));
        return { placed: null, displaced };
      },

      undoBookmarkChange: (change) => {
        if (!stillAsLeft(get().bookmarks, change)) return false;
        const { placed, displaced } = change;
        set((prev) => ({
          bookmarks: [
            ...prev.bookmarks.filter((b) => !(placed && sameRibbon(b, placed))),
            ...displaced,
          ],
        }));
        return true;
      },

      setLabel: (color, name) =>
        set((prev) => {
          const trimmed = name.trim();
          const labels = { ...prev.labels };
          if (trimmed) labels[color] = trimmed;
          else delete labels[color];
          return { labels };
        }),
    }),
    withPersistReadLog({
      name: QURAN_BOOKMARKS_STORE_KEY,
      storage: createJSONStorage(() => Storage),
    })
  )
);

import { BookmarkColor } from "@/enums/quran";
import { useBookmarkStore, type Bookmark } from "@/stores/quranBookmarks";

const RED_AT_KAHF: Bookmark = {
  surah: 18,
  ayah: 10,
  page: 294,
  color: BookmarkColor.GARNET,
  createdAt: 100,
};
const GREEN_HERE: Bookmark = {
  surah: 2,
  ayah: 255,
  page: 42,
  color: BookmarkColor.PINE,
  createdAt: 200,
};
const BLUE_ELSEWHERE: Bookmark = {
  surah: 36,
  ayah: 1,
  page: 440,
  color: BookmarkColor.INDIGO,
  createdAt: 300,
};

const marks = () => useBookmarkStore.getState().bookmarks;
// The store keeps no order a reader sees, so compare by colour.
const byColour = (list: readonly Bookmark[]) =>
  [...list].sort((a, b) => a.color.localeCompare(b.color));

beforeEach(() =>
  useBookmarkStore.setState({ bookmarks: [RED_AT_KAHF, GREEN_HERE, BLUE_ELSEWHERE], labels: {} })
);

describe("useBookmarkStore", () => {
  it("moves a ribbon onto an ayah, taking the ayah's own ribbon off", () => {
    useBookmarkStore.getState().setBookmark(2, 255, 42, BookmarkColor.GARNET);
    expect(marks()).toHaveLength(2);
    expect(marks()).toContainEqual(BLUE_ELSEWHERE);
    expect(marks()).toContainEqual(
      expect.objectContaining({ surah: 2, ayah: 255, page: 42, color: BookmarkColor.GARNET })
    );
  });

  it("undoes a move by putting both ribbons back exactly where they were", () => {
    const before = byColour(marks());
    const change = useBookmarkStore.getState().setBookmark(2, 255, 42, BookmarkColor.GARNET);
    expect(useBookmarkStore.getState().undoBookmarkChange(change)).toBe(true);
    expect(byColour(marks())).toEqual(before);
  });

  it("undoes a removal with the ribbon's own page and date", () => {
    const before = byColour(marks());
    const change = useBookmarkStore.getState().removeBookmark(2, 255);
    expect(marks()).not.toContainEqual(GREEN_HERE);
    useBookmarkStore.getState().undoBookmarkChange(change);
    expect(byColour(marks())).toEqual(before);
  });

  it("undoes setting a free ribbon by taking it off again", () => {
    useBookmarkStore.setState({ bookmarks: [BLUE_ELSEWHERE] });
    const change = useBookmarkStore.getState().setBookmark(2, 255, 42, BookmarkColor.BRASS);
    useBookmarkStore.getState().undoBookmarkChange(change);
    expect(marks()).toEqual([BLUE_ELSEWHERE]);
  });

  it("keeps a ribbon placed after the change when an older change is undone", () => {
    const change = useBookmarkStore.getState().setBookmark(2, 255, 42, BookmarkColor.GARNET);
    useBookmarkStore.getState().setBookmark(3, 7, 50, BookmarkColor.BRASS);
    useBookmarkStore.getState().undoBookmarkChange(change);
    expect(marks()).toContainEqual(expect.objectContaining({ surah: 3, ayah: 7 }));
    expect(marks()).toContainEqual(RED_AT_KAHF);
  });

  it("does not undo a move once the moved ribbon was moved again", () => {
    const change = useBookmarkStore.getState().setBookmark(2, 255, 42, BookmarkColor.GARNET);
    useBookmarkStore.getState().setBookmark(3, 7, 50, BookmarkColor.GARNET);
    const after = byColour(marks());
    expect(useBookmarkStore.getState().undoBookmarkChange(change)).toBe(false);
    expect(byColour(marks())).toEqual(after);
  });

  it("does not undo a move once a newer ribbon holds a colour it would bring back", () => {
    const change = useBookmarkStore.getState().setBookmark(2, 255, 42, BookmarkColor.GARNET);
    useBookmarkStore.getState().setBookmark(3, 7, 50, BookmarkColor.PINE);
    const after = byColour(marks());
    expect(useBookmarkStore.getState().undoBookmarkChange(change)).toBe(false);
    expect(byColour(marks())).toEqual(after);
  });

  it("does not undo a removal once a newer ribbon holds that ayah", () => {
    const change = useBookmarkStore.getState().removeBookmark(2, 255);
    useBookmarkStore.getState().setBookmark(2, 255, 42, BookmarkColor.BRASS);
    const after = byColour(marks());
    expect(useBookmarkStore.getState().undoBookmarkChange(change)).toBe(false);
    expect(byColour(marks())).toEqual(after);
  });
});

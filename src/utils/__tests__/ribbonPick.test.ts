import { BookmarkColor } from "@/enums/quran";
import { RIBBON_PICK, ribbonPick } from "@/utils/ribbonPick";

const HERE = { surah: 2, ayah: 255 };
const mark = (surah: number, ayah: number, color: BookmarkColor) => ({
  surah,
  ayah,
  page: 1,
  color,
  createdAt: 0,
});

describe("ribbonPick", () => {
  it("sets a free ribbon on the ayah", () => {
    expect(ribbonPick([], BookmarkColor.GARNET, HERE)).toBe(RIBBON_PICK.SET);
  });

  it("takes off the ribbon this ayah already holds", () => {
    const marks = [mark(2, 255, BookmarkColor.GARNET)];
    expect(ribbonPick(marks, BookmarkColor.GARNET, HERE)).toBe(RIBBON_PICK.REMOVE);
  });

  it("asks before moving a ribbon another ayah holds", () => {
    const marks = [mark(1, 1, BookmarkColor.GARNET)];
    expect(ribbonPick(marks, BookmarkColor.GARNET, HERE)).toBe(RIBBON_PICK.ASK_MOVE);
  });

  it("reads only the picked colour's ribbon", () => {
    const marks = [mark(2, 255, BookmarkColor.BRASS), mark(1, 1, BookmarkColor.PINE)];
    expect(ribbonPick(marks, BookmarkColor.GARNET, HERE)).toBe(RIBBON_PICK.SET);
  });

  it("does not take the same ayah number in another surah for this one", () => {
    const marks = [mark(3, 255, BookmarkColor.GARNET)];
    expect(ribbonPick(marks, BookmarkColor.GARNET, HERE)).toBe(RIBBON_PICK.ASK_MOVE);
  });
});

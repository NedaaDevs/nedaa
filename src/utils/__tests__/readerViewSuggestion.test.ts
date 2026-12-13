import { TextSize } from "@/enums/app";
import { ReaderView } from "@/enums/quranReader";
import { LARGE_FONT_SCALE, suggestReaderView } from "@/utils/readerViewSuggestion";

const plain = { fontScale: 1, screenReader: false, appTextSize: TextSize.DEFAULT };

describe("suggestReaderView", () => {
  it("suggests Full to a reader with none of the signs", () => {
    expect(suggestReaderView(plain)).toBe(ReaderView.FULL);
  });

  it.each([
    [1.14, ReaderView.FULL],
    [LARGE_FONT_SCALE, ReaderView.SIMPLE],
    [2, ReaderView.SIMPLE],
  ])("suggests by the phone's text scale %s", (fontScale, view) => {
    expect(suggestReaderView({ ...plain, fontScale })).toBe(view);
  });

  it("suggests Simple when a screen reader runs", () => {
    expect(suggestReaderView({ ...plain, screenReader: true })).toBe(ReaderView.SIMPLE);
  });

  it.each([
    [TextSize.DEFAULT, ReaderView.FULL],
    [TextSize.LARGE, ReaderView.FULL],
    [TextSize.XLARGE, ReaderView.SIMPLE],
    [TextSize.MAX, ReaderView.SIMPLE],
  ])("suggests by the app text size %s", (appTextSize, view) => {
    expect(suggestReaderView({ ...plain, appTextSize })).toBe(view);
  });
});

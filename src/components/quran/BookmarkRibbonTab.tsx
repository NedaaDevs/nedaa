import { Path } from "react-native-svg";

import type { BookmarkColor, QuranThemeType } from "@/enums/quran";
import { bookmarkInk, bookmarkTabPath, type BookmarkTabPlace } from "@/utils/bookmarkMarker";

export const BOOKMARK_RIBBON_TAB = "bookmark-ribbon-tab";

type BookmarkRibbonTabProps = {
  color: BookmarkColor;
  quranTheme: QuranThemeType;
  // In its parent Svg's left-to-right units, as `bookmarkTabPlace` gives it.
  place: BookmarkTabPlace;
};

// A bookmark's ribbon tab in the page's margin, at its ayah's line.
const BookmarkRibbonTab = ({ color, quranTheme, place }: BookmarkRibbonTabProps) => (
  <Path
    testID={BOOKMARK_RIBBON_TAB}
    d={bookmarkTabPath(place)}
    fill={bookmarkInk(color, quranTheme)}
  />
);

export default BookmarkRibbonTab;

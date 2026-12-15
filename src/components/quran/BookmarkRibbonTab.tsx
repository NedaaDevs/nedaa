import Svg, { Path } from "react-native-svg";

import type { BookmarkColor, QuranThemeType } from "@/enums/quran";
import { bookmarkInk, bookmarkTabPath, type BookmarkTabPlace } from "@/utils/bookmarkMarker";

export const BOOKMARK_RIBBON_TAB = "bookmark-ribbon-tab";

type BookmarkRibbonTabProps = {
  color: BookmarkColor;
  quranTheme: QuranThemeType;
  // In its parent's left-to-right box, as `bookmarkTabPlace` gives it.
  place: BookmarkTabPlace;
};

// A bookmark's ribbon tab in the page's margin, at its ayah's line.
const BookmarkRibbonTab = ({ color, quranTheme, place }: BookmarkRibbonTabProps) => (
  <Svg
    testID={BOOKMARK_RIBBON_TAB}
    pointerEvents="none"
    width={place.w}
    height={place.h}
    style={{ position: "absolute", left: place.x, top: place.y }}>
    <Path d={bookmarkTabPath(place)} fill={bookmarkInk(color, quranTheme)} />
  </Svg>
);

export default BookmarkRibbonTab;

import { View } from "react-native";

import EnginePageMarginTap from "@/components/quran/engine/EnginePageMarginTap";
import { PAGE_TAP_PART, type PageTapHandler } from "@/utils/readerGestures";
import PageHeader from "@/components/quran/PageHeader";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { PageHeadForm } from "@/enums/quranReader";
import { surahForPage } from "@/services/quran-engine/engineAtlas";
import { ENGINE_INK_INSET } from "@/utils/enginePageBox";
import { juzForPage } from "@/utils/juz";

type EnginePageRunningHeadProps = {
  page: number;
  version: MushafVersion;
  quranTheme: QuranThemeType;
  // The width of the page's place on the screen.
  width: number;
  onTap?: PageTapHandler;
  onSwipe?: (pages: number) => void;
  zoomed?: boolean;
  nativeID?: string;
};

// The surah and juz names over one page, as wide as the page's place.
const EnginePageRunningHead = ({
  page,
  version,
  quranTheme,
  width,
  onTap,
  onSwipe,
  zoomed,
  nativeID,
}: EnginePageRunningHeadProps) => (
  <EnginePageMarginTap
    page={page}
    part={PAGE_TAP_PART.HEAD}
    onTap={onTap}
    onSwipe={onSwipe}
    zoomed={zoomed}>
    <View nativeID={nativeID} style={{ width }}>
      <PageHeader
        form={PageHeadForm.LINE}
        surahName=""
        surahNumber={surahForPage(page)}
        juz={juzForPage(page)}
        version={version}
        quranTheme={quranTheme}
        inset={Math.round(width * ENGINE_INK_INSET)}
      />
    </View>
  </EnginePageMarginTap>
);

export default EnginePageRunningHead;

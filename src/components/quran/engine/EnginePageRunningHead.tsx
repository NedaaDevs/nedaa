import { View } from "react-native";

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
};

// The surah and juz names over one page, as wide as the page's place.
const EnginePageRunningHead = ({
  page,
  version,
  quranTheme,
  width,
}: EnginePageRunningHeadProps) => (
  <View style={{ width }}>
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
);

export default EnginePageRunningHead;

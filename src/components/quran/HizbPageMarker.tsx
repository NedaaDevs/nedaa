import { View } from "react-native";

import HizbMedallion from "@/components/quran/HizbMedallion";
import { BUNDLED_ORNAMENT_META, NEDAA_STYLE_ID } from "@/constants/Quran";
import { MushafVersion, OrnamentAsset, OrnamentCategory, QuranThemeType } from "@/enums/quran";
import { usePageHolderArt } from "@/hooks/usePageHolderArt";

interface HizbPageMarkerProps {
  rub: number;
  height: number;
  version: MushafVersion;
  quranTheme: QuranThemeType;
}

// Resolves the installed page-holder pack once, so every placement of the mark
// uses the same artwork and panel geometry as the current reader theme.
const HizbPageMarker = ({ rub, height, version, quranTheme }: HizbPageMarkerProps) => {
  const { styleId: holderStyle, meta: holderMeta } = usePageHolderArt(version);
  const packHizb = holderMeta.assets[OrnamentAsset.HIZB];
  const hizbMeta =
    packHizb ?? BUNDLED_ORNAMENT_META[OrnamentCategory.PAGE_HOLDER].assets[OrnamentAsset.HIZB];

  if (!hizbMeta) return null;

  return (
    <View pointerEvents="none" style={{ width: height * hizbMeta.aspect, height }}>
      <HizbMedallion
        rub={rub}
        width={height * hizbMeta.aspect}
        height={height}
        version={version}
        quranTheme={quranTheme}
        styleId={packHizb ? holderStyle : NEDAA_STYLE_ID}
        panel={hizbMeta.panel}
      />
    </View>
  );
};

export default HizbPageMarker;

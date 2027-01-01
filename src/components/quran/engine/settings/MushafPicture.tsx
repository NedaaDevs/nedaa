import { Image } from "react-native";

import { Box } from "@/components/ui/box";
import { ENGINE_MUSHAF_PAGE, ENGINE_MUSHAF_PHRASE } from "@/constants/EngineMushafs";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import type { EngineMushaf } from "@/enums/quranReader";
import { useReaderPage } from "@/hooks/useReaderPage";

export const MUSHAF_PICTURE = { PHRASE: "phrase", PAGE: "page" } as const;
type MushafPictureKind = (typeof MUSHAF_PICTURE)[keyof typeof MUSHAF_PICTURE];

const PICTURES = {
  [MUSHAF_PICTURE.PHRASE]: ENGINE_MUSHAF_PHRASE,
  [MUSHAF_PICTURE.PAGE]: ENGINE_MUSHAF_PAGE,
} as const satisfies Record<MushafPictureKind, unknown>;

/** A few words or a whole page of a mushaf, on the reader's own paper. */
const MushafPicture = ({ mushaf, kind }: { mushaf: EngineMushaf; kind: MushafPictureKind }) => {
  const { textTint, background } = QURAN_THEME_COLORS[useReaderPage().theme];
  const { sources, ratio } = PICTURES[kind];
  return (
    <Box
      width={kind === MUSHAF_PICTURE.PAGE ? "100%" : "$20"}
      padding="$2"
      borderWidth={1}
      borderColor="$border"
      borderRadius="$chip"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ backgroundColor: background }}>
      <Image
        source={sources[mushaf]}
        style={{ width: "100%", height: undefined, aspectRatio: ratio, tintColor: textTint }}
        resizeMode="contain"
        fadeDuration={0}
      />
    </Box>
  );
};

export default MushafPicture;

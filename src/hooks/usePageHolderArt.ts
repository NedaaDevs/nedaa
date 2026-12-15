import { BUNDLED_ORNAMENT_META, NEDAA_STYLE_ID, type OrnamentPackMeta } from "@/constants/Quran";
import { MushafVersion, OrnamentCategory } from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";
import { effectiveOrnamentStyle } from "@/utils/quranOrnaments";

const BUNDLED_HOLDER_META = BUNDLED_ORNAMENT_META[OrnamentCategory.PAGE_HOLDER];

// The page holder's style for an edition and the measures of its art. The
// bundled art keeps its own measures, whatever pack another edition installed.
export const usePageHolderArt = (
  version: MushafVersion
): { styleId: string; meta: OrnamentPackMeta } => {
  const styleId = useQuranStore((s) =>
    effectiveOrnamentStyle(
      s.ornamentStyle[OrnamentCategory.PAGE_HOLDER],
      s.ornamentResolved[OrnamentCategory.PAGE_HOLDER]?.[version]
    )
  );
  const packMeta = useQuranStore((s) => s.ornamentMeta[OrnamentCategory.PAGE_HOLDER]);
  const meta = styleId === NEDAA_STYLE_ID ? BUNDLED_HOLDER_META : (packMeta ?? BUNDLED_HOLDER_META);
  return { styleId, meta };
};

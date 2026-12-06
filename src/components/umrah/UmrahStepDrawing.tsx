import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { DrawingKey, type DrawingKeyRow } from "@/components/umrah/DrawingKey";
import { HairFingertip } from "@/components/umrah/illustrations/HairFingertip";
import { HairHeads } from "@/components/umrah/illustrations/HairHeads";
import { Idtiba } from "@/components/umrah/illustrations/Idtiba";
import { KaabaPlan } from "@/components/umrah/illustrations/KaabaPlan";
import { Masa } from "@/components/umrah/illustrations/Masa";
import { UMRAH_STEP_CONTENT, type Gender, type UmrahStepContent } from "@/enums/umrah";
import { showsMen, showsWomen } from "@/utils/umrahAudience";

const KAABA_KEY: DrawingKeyRow[] = [
  { term: "umrah.drawing.kaaba.blackStone", text: "umrah.drawing.kaaba.blackStoneText" },
  { term: "umrah.drawing.kaaba.yemeni", text: "umrah.drawing.kaaba.yemeniText" },
  { term: "umrah.drawing.kaaba.hijr", text: "umrah.drawing.kaaba.hijrText" },
];

const SAFA_ROW = { term: "umrah.drawing.masa.safa", text: "umrah.drawing.masa.safaText" };
const MARWA_ROW = { term: "umrah.drawing.masa.marwa", text: "umrah.drawing.masa.marwaText" };
const MARKERS_ROW = { term: "umrah.drawing.masa.markers", text: "umrah.drawing.masa.markersText" };

const HEADS_KEY: DrawingKeyRow[] = [
  { term: "umrah.drawing.hair.halq", text: "umrah.drawing.hair.halqText" },
  { term: "umrah.drawing.hair.taqseer", text: "umrah.drawing.hair.taqseerText" },
];

const FINGERTIP_KEY: DrawingKeyRow[] = [
  { term: "umrah.drawing.hair.cut", text: "umrah.drawing.hair.cutText" },
];

const Drawn = ({ drawing, rows }: { drawing: ReactNode; rows: DrawingKeyRow[] }) => (
  <SkyOccluder>
    <VStack gap="$3">
      {drawing}
      <DrawingKey rows={rows} />
    </VStack>
  </SkyOccluder>
);

const masaRows = (audience: Gender | null) =>
  showsMen(audience) ? [SAFA_ROW, MARKERS_ROW, MARWA_ROW] : [SAFA_ROW, MARWA_ROW];

/** What each kind of step content draws; the step body shows the rest. */
// Keyed on every content id, so a new one fails the build until placed.
const DRAWING: Record<UmrahStepContent, (audience: Gender | null) => ReactNode> = {
  [UMRAH_STEP_CONTENT.MIQAT]: () => null,
  [UMRAH_STEP_CONTENT.GARMENTS]: () => null,
  [UMRAH_STEP_CONTENT.OPEN_DUA]: () => null,
  [UMRAH_STEP_CONTENT.KAABA_PLAN]: () => <Drawn drawing={<KaabaPlan />} rows={KAABA_KEY} />,
  [UMRAH_STEP_CONTENT.MASA]: (audience) => (
    <Drawn drawing={<Masa audience={audience} />} rows={masaRows(audience)} />
  ),
  [UMRAH_STEP_CONTENT.HAIR]: (audience) => (
    <VStack gap="$section">
      {showsMen(audience) ? <Drawn drawing={<HairHeads />} rows={HEADS_KEY} /> : null}
      {showsWomen(audience) ? <Drawn drawing={<HairFingertip />} rows={FINGERTIP_KEY} /> : null}
    </VStack>
  ),
};

/** A step's drawing and its key, for the guide's audience. */
export const UmrahStepDrawing = ({
  content,
  audience,
}: {
  content: UmrahStepContent;
  audience: Gender | null;
}) => DRAWING[content](audience);

/** The men's Idtiba line, with the figure beside it. */
export const IdtibaNote = ({ text }: { text: string }) => {
  const { t } = useTranslation();
  return (
    <SkyOccluder>
      <HStack gap="$3" alignItems="center">
        <Idtiba />
        <Text flex={1} size="sm" typography="body" color="$fg">
          {t(text)}
        </Text>
      </HStack>
    </SkyOccluder>
  );
};

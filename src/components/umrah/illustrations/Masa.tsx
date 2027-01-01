import { useTranslation } from "react-i18next";
import { Circle, G, Line, Path, type ColumnMajorTransformMatrix } from "react-native-svg";

import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { Drawing, useDrawingInk, type DrawingLook } from "@/components/umrah/illustrations/Drawing";
import { useRTL } from "@/contexts/RTLContext";
import { SAI_DIRECTION, type Gender, type SaiDirection } from "@/enums/umrah";
import { showsMen } from "@/utils/umrahAudience";

const VIEW_BOX = [0, 0, 320, 96] as const;
const WIDTH = 296;
const BADGE_Y = 30;

/** Where Safa, the markers and Marwa sit, drawn left to right. */
const SPOT = { SAFA: 48, MARKERS: 138, MARWA: 272 } as const;

/** The track as drawn, and mirrored about its middle for right to left. */
const AS_DRAWN: ColumnMajorTransformMatrix = [1, 0, 0, 1, 0, 0];
const MIRRORED: ColumnMajorTransformMatrix = [-1, 0, 0, 1, VIEW_BOX[2], 0];

/** The spoken name of a lap's way along the track. */
const WAY_TEXT: Record<SaiDirection, string> = {
  [SAI_DIRECTION.SAFA_TO_MARWA]: "umrah.safaToMarwa",
  [SAI_DIRECTION.MARWA_TO_SAFA]: "umrah.marwaToSafa",
};

/** The hills' paths, and the chevron at each end of the lane. */
const HILL = {
  SAFA: "M14,80 Q28,54 50,52 Q70,54 82,80 Z",
  MARWA: "M238,80 Q250,54 270,52 Q292,54 306,80 Z",
} as const;
const CHEVRON = { TO_MARWA: "M228,64 L238,70 L228,76", TO_SAFA: "M92,64 L82,70 L92,76" } as const;

type Props = {
  audience: Gender | null;
  /** Draws one lap's way: its end filled, one arrow, the hills named. */
  toward?: SaiDirection;
} & DrawingLook;

/** The Mas'a from Safa to Marwa; Safa sits where reading starts. */
// The green markers and their key are for a man, and for "show both".
export const Masa = ({ audience, toward, width, decorative = false }: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const ink = useDrawingInk();
  const men = showsMen(audience);
  const at = (x: number) => (isRTL ? VIEW_BOX[2] - x : x);
  const spots = men ? [SPOT.SAFA, SPOT.MARKERS, SPOT.MARWA] : [SPOT.SAFA, SPOT.MARWA];
  const badges =
    toward || decorative ? [] : spots.map((x, i) => ({ n: i + 1, x: at(x), y: BADGE_Y }));
  const toMarwa = toward === SAI_DIRECTION.SAFA_TO_MARWA;
  const toSafa = toward === SAI_DIRECTION.MARWA_TO_SAFA;
  const spoken = toward
    ? t(WAY_TEXT[toward])
    : t(men ? "a11y.umrah.drawing.masaMen" : "a11y.umrah.drawing.masa");
  const label = decorative ? undefined : spoken;

  const drawing = (
    <Drawing name="masa" viewBox={VIEW_BOX} width={width ?? WIDTH} label={label} badges={badges}>
      <G testID="umrah-masa-track" transform={isRTL ? MIRRORED : AS_DRAWN}>
        <Line
          x1="8"
          y1="80"
          x2="312"
          y2="80"
          stroke={ink.body}
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity={0.25}
        />
        {/* Safa, then Marwa: two low hills; a lap's end is filled. */}
        <Path
          d={HILL.SAFA}
          fill={toSafa ? ink.line : ink.cloth}
          stroke={ink.line}
          strokeWidth="1.5"
        />
        <Path
          d={HILL.MARWA}
          fill={toMarwa ? ink.line : ink.cloth}
          stroke={ink.line}
          strokeWidth="1.5"
        />
        <Line
          x1="82"
          y1="70"
          x2="238"
          y2="70"
          stroke={ink.line}
          strokeWidth={toward ? "3" : "1.5"}
        />
        {men ? (
          <G testID="umrah-masa-markers">
            <Line
              x1="118"
              y1="70"
              x2="158"
              y2="70"
              stroke={ink.green}
              strokeWidth="6"
              opacity={0.45}
            />
            <Line x1="118" y1="50" x2="118" y2="80" stroke={ink.green} strokeWidth="1.5" />
            <Circle cx="118" cy="48" r="3.5" fill={ink.green} />
            <Line x1="158" y1="50" x2="158" y2="80" stroke={ink.green} strokeWidth="1.5" />
            <Circle cx="158" cy="48" r="3.5" fill={ink.green} />
          </G>
        ) : null}
        {[toSafa ? null : CHEVRON.TO_MARWA, toMarwa ? null : CHEVRON.TO_SAFA].map((d) =>
          d ? (
            <Path
              key={d}
              testID={d === CHEVRON.TO_MARWA ? "umrah-masa-to-marwa" : "umrah-masa-to-safa"}
              d={d}
              fill="none"
              stroke={ink.line}
              strokeWidth={toward ? "3" : "1.5"}
              strokeLinejoin="round"
            />
          ) : null
        )}
      </G>
    </Drawing>
  );
  if (!toward) return drawing;

  // The names follow reading, as the mirrored track does: Safa at the start.
  return (
    <VStack gap="$1" width="100%" maxWidth={width} alignSelf="center">
      {drawing}
      <HStack
        justifyContent="space-between"
        paddingHorizontal="$2"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Text size="lg" bold color={toSafa ? "$accentText" : "$fg"}>
          {t("umrah.safa")}
        </Text>
        <Text size="lg" bold color={toMarwa ? "$accentText" : "$fg"}>
          {t("umrah.marwa")}
        </Text>
      </HStack>
    </VStack>
  );
};

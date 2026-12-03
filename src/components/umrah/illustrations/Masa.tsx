import { useTranslation } from "react-i18next";
import { Circle, G, Line, Path, type ColumnMajorTransformMatrix } from "react-native-svg";

import { Drawing, useDrawingInk } from "@/components/umrah/illustrations/Drawing";
import { useRTL } from "@/contexts/RTLContext";
import type { Gender } from "@/enums/umrah";
import { showsMen } from "@/utils/umrahAudience";

const VIEW_BOX = [0, 0, 320, 96] as const;
const WIDTH = 296;
const BADGE_Y = 30;

/** Where Safa, the markers and Marwa sit, drawn left to right. */
const SPOT = { SAFA: 48, MARKERS: 138, MARWA: 272 } as const;

/** The track as drawn, and mirrored about its middle for right to left. */
const AS_DRAWN: ColumnMajorTransformMatrix = [1, 0, 0, 1, 0, 0];
const MIRRORED: ColumnMajorTransformMatrix = [-1, 0, 0, 1, VIEW_BOX[2], 0];

/** The Mas'a from Safa to Marwa; Safa sits where reading starts. */
// The green markers and their key are for a man, and for "show both".
export const Masa = ({ audience }: { audience: Gender | null }) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const ink = useDrawingInk();
  const men = showsMen(audience);
  const at = (x: number) => (isRTL ? VIEW_BOX[2] - x : x);
  const spots = men ? [SPOT.SAFA, SPOT.MARKERS, SPOT.MARWA] : [SPOT.SAFA, SPOT.MARWA];
  const badges = spots.map((x, i) => ({ n: i + 1, x: at(x), y: BADGE_Y }));

  return (
    <Drawing
      name="masa"
      viewBox={VIEW_BOX}
      width={WIDTH}
      label={t(men ? "a11y.umrah.drawing.masaMen" : "a11y.umrah.drawing.masa")}
      badges={badges}>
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
        {/* Safa, then Marwa: two low hills at the ends of the track. */}
        <Path
          d="M14,80 Q28,54 50,52 Q70,54 82,80 Z"
          fill={ink.cloth}
          stroke={ink.line}
          strokeWidth="1.5"
        />
        <Path
          d="M238,80 Q250,54 270,52 Q292,54 306,80 Z"
          fill={ink.cloth}
          stroke={ink.line}
          strokeWidth="1.5"
        />
        <Line x1="82" y1="70" x2="238" y2="70" stroke={ink.line} strokeWidth="1.5" />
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
        <Path
          d="M228,64 L238,70 L228,76"
          fill="none"
          stroke={ink.line}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <Path
          d="M92,64 L82,70 L92,76"
          fill="none"
          stroke={ink.line}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </G>
    </Drawing>
  );
};

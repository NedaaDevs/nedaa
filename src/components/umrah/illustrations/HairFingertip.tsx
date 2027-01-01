import { useTranslation } from "react-i18next";
import { Line, Path } from "react-native-svg";

import { Drawing, useDrawingInk, type DrawingLook } from "@/components/umrah/illustrations/Drawing";

const VIEW_BOX = [0, 0, 200, 112] as const;
const WIDTH = 180;

/** 1 where to cut. */
const BADGES = [{ n: 1, x: 163, y: 74 }] as const;

/** Five strands of the lock, each swaying the other way to the last. */
const STRANDS = [70, 78, 86, 94, 102].map((x, i) => ({ x, sway: i % 2 ? 4 : -4 }));

/** A fingertip held to the ends of the hair marks how much to cut. */
export const HairFingertip = ({ width = WIDTH, decorative = false }: DrawingLook) => {
  const { t } = useTranslation();
  const ink = useDrawingInk();
  return (
    <Drawing
      name="fingertip"
      viewBox={VIEW_BOX}
      width={width}
      label={decorative ? undefined : t("a11y.umrah.drawing.fingertip")}
      badges={decorative ? [] : BADGES}>
      {STRANDS.map(({ x, sway }) => (
        <Path
          key={x}
          d={`M${x + 6},8 Q${x + sway},40 ${x},74`}
          fill="none"
          stroke={ink.body}
          strokeWidth="2"
          strokeLinecap="round"
          opacity={0.35}
        />
      ))}
      {/* The ends that are cut, dashed. */}
      {STRANDS.map(({ x, sway }) => (
        <Path
          key={`end-${x}`}
          d={`M${x},74 Q${x - sway / 2},86 ${x},98`}
          fill="none"
          stroke={ink.line}
          strokeWidth="2"
          strokeDasharray="3,3"
        />
      ))}
      {/* The finger, and its first joint level with the cut. */}
      <Line
        x1="134"
        y1="40"
        x2="134"
        y2="90"
        stroke={ink.body}
        strokeWidth="20"
        strokeLinecap="round"
        opacity={0.2}
      />
      <Line
        x1="126"
        y1="76"
        x2="142"
        y2="76"
        stroke={ink.body}
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity={0.45}
      />
      <Line
        x1="58"
        y1="74"
        x2="150"
        y2="74"
        stroke={ink.line}
        strokeWidth="1.2"
        strokeDasharray="5,3"
      />
      <Line x1="150" y1="74" x2="154" y2="74" stroke={ink.line} strokeWidth="0.8" opacity={0.5} />
    </Drawing>
  );
};

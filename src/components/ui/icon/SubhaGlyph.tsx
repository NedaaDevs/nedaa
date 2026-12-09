import Svg, { Circle, Path } from "react-native-svg";

type Props = { size?: number; color?: string; strokeWidth?: number };

/** One bead's radius; the head bead is drawn a little larger. */
const BEAD = 1.35;
const HEAD_BEAD = 1.6;

/** The seven beads around the loop, clockwise from the top, on the 24 grid. */
const LOOP: readonly (readonly [number, number])[] = [
  [12, 3.4],
  [16.38, 5.22],
  [18.2, 9.6],
  [16.38, 13.98],
  [7.62, 13.98],
  [5.8, 9.6],
  [7.62, 5.22],
];

/**
 * Prayer beads, the Athkar tab's glyph: a loop of beads, the head bead and its
 * tassel, drawn like the Lucide set beside it. It has no direction, so RTL
 * draws it as it is. `Icon` passes its size, colour and stroke.
 */
export const SubhaGlyph = ({ size, color, strokeWidth }: Props) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round">
    {LOOP.map(([cx, cy]) => (
      <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={BEAD} />
    ))}
    <Circle cx={12} cy={15.9} r={HEAD_BEAD} />
    <Path d="M12 17.5v2.1" />
    <Path d="M10.2 22.4 12 19.6l1.8 2.8" />
  </Svg>
);

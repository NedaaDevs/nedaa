import Svg, { Circle } from "react-native-svg";

import { useThemeColor } from "@/components/ui/theme-color";

const SIZE_PRESETS = {
  sm: { size: 28, strokeWidth: 3 },
  /** A download's progress inside its 44 pt control. */
  download: { size: 32, strokeWidth: 2.5 },
  md: { size: 48, strokeWidth: 5 },
  lg: { size: 120, strokeWidth: 5 },
} as const;

type RingSize = keyof typeof SIZE_PRESETS;

type Props = {
  /** Fraction complete, clamped to 0–1. */
  progress: number;
  size?: RingSize;
  /** A theme token or a colour. */
  color?: string;
  /** The track's token; without one the track is the arc's colour, faint. */
  track?: string;
  /** A dashed track, for progress that is waiting rather than moving. */
  dashed?: boolean;
};

const DASH = "3 3";
const FAINT_TRACK = 0.15;

export const Ring = ({
  progress,
  size = "md",
  color = "$accentPrimary",
  track,
  dashed = false,
}: Props) => {
  const ringColor = useThemeColor(color);
  const trackColor = useThemeColor(track ?? color);
  const { size: diameter, strokeWidth } = SIZE_PRESETS[size];
  const fraction = Math.min(Math.max(progress, 0), 1);

  const radius = (diameter - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - fraction);

  return (
    <Svg
      width={diameter}
      height={diameter}
      viewBox={`0 0 ${diameter} ${diameter}`}
      style={{ transform: [{ rotate: "-90deg" }] }}>
      {/* Background track */}
      <Circle
        cx={diameter / 2}
        cy={diameter / 2}
        r={radius}
        stroke={trackColor}
        strokeWidth={strokeWidth}
        fill="none"
        opacity={track ? 1 : FAINT_TRACK}
        strokeDasharray={dashed ? DASH : undefined}
      />
      {/* Progress arc */}
      <Circle
        cx={diameter / 2}
        cy={diameter / 2}
        r={radius}
        stroke={ringColor}
        strokeWidth={strokeWidth}
        fill="none"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
        strokeLinecap="round"
      />
    </Svg>
  );
};

/** The diameter of a ring size, for a parent that sizes itself to the ring. */
export const ringDiameter = (size: RingSize) => SIZE_PRESETS[size].size;

export type { RingSize };

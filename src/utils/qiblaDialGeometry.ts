import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";

type Point = { x: number; y: number };

/** A point at `radius` on a compass bearing: clockwise from the top, y down. */
export const polarPoint = (center: number, radius: number, bearing: number): Point => {
  const radians = (bearing * Math.PI) / 180;
  return { x: center + Math.sin(radians) * radius, y: center - Math.cos(radians) * radius };
};

// Two decimals keep the path short and free of float noise.
const coordinate = (value: number) => Number(value.toFixed(2));
const pair = ({ x, y }: Point) => `${coordinate(x)} ${coordinate(y)}`;

type WedgeInput = {
  center: number;
  inner: number;
  outer: number;
  bearing: number;
  halfWidth: number;
};

/** An SVG ring sector centred on `bearing`, `halfWidth` either side. */
export const wedgePath = ({ center, inner, outer, bearing, halfWidth }: WedgeInput): string => {
  const start = bearing - halfWidth;
  const end = bearing + halfWidth;
  const largeArc = halfWidth * 2 > 180 ? 1 : 0;
  return [
    `M ${pair(polarPoint(center, outer, start))}`,
    `A ${outer} ${outer} 0 ${largeArc} 1 ${pair(polarPoint(center, outer, end))}`,
    `L ${pair(polarPoint(center, inner, end))}`,
    `A ${inner} ${inner} 0 ${largeArc} 0 ${pair(polarPoint(center, inner, start))}`,
    "Z",
  ].join(" ");
};

/** The largest the dial draws, in points, on each device class. */
export const QIBLA_DIAL_MAX_SIZE = { COMPACT: 320, EXPANDED: 340 } as const;

/** The smallest the dial draws, so a split-screen sliver keeps it readable. */
export const QIBLA_DIAL_MIN_SIZE = 200;

type DialSizeInput = { availableWidth: number; gutter: number; expanded: boolean };

/** The dial's diameter: the available column, capped per device class. */
export const getQiblaDialSize = ({ availableWidth, gutter, expanded }: DialSizeInput): number => {
  const column = expanded ? Math.min(availableWidth, EXPANDED_WIDTH.DIALOG) : availableWidth;
  const cap = expanded ? QIBLA_DIAL_MAX_SIZE.EXPANDED : QIBLA_DIAL_MAX_SIZE.COMPACT;
  return Math.max(QIBLA_DIAL_MIN_SIZE, Math.min(column - gutter * 2, cap));
};

import type { ReactNode } from "react";
import { View, type AccessibilityProps } from "react-native";
import Svg from "react-native-svg";

import { NumberBadge } from "@/components/ui/number-badge";
import { useThemeColor } from "@/components/ui/theme-color";

/** Half the small badge's diameter: a badge is centred on its point. */
const BADGE_RADIUS = 10;

/** The guide's drawing inks: one family with the Ihram figures. */
export const useDrawingInk = () => ({
  /** Strokes, arrows and leader lines. */
  line: useThemeColor("$accent"),
  /** Cloth and other filled shapes, in the raised surface colour. */
  cloth: useThemeColor("$raised"),
  /** Faint body shapes. */
  body: useThemeColor("$muted"),
  /** The Mas'a's green markers. */
  green: useThemeColor("$success"),
});

/** A numbered key, centred on a point of the drawing in viewBox units. */
export type DrawingBadge = { n: number; x: number; y: number };

/** How a screen draws a picture other than in its step. */
export type DrawingLook = {
  /** Its widest size, in place of the drawing's own. */
  width?: number;
  /** Without its key's numbers, and hidden from screen readers: no key stands beside it. */
  decorative?: boolean;
};

type Props = {
  /** Names the drawing for tests: `umrah-drawing-<name>`. */
  name: string;
  /** minX, minY, width, height. */
  viewBox: readonly [number, number, number, number];
  /** The drawing's widest size; a narrower column shrinks it to fit. */
  width: number;
  /** What the drawing shows, spoken as one image; without it, it is hidden. */
  label?: string;
  badges?: readonly DrawingBadge[];
  children: ReactNode;
};

const hidden: AccessibilityProps = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
};

/** A guide drawing with its keys, placed by share so they hold at any width. */
// Both caps keep the ratio: Yoga sizes height first, then clamps width.
// Always left to right; a drawing that follows the reading mirrors itself.
export const Drawing = ({ name, viewBox, width, label, badges = [], children }: Props) => {
  const [minX, minY, boxWidth, boxHeight] = viewBox;
  const a11y: AccessibilityProps = label
    ? { accessible: true, accessibilityRole: "image", accessibilityLabel: label }
    : hidden;
  return (
    <View
      testID={`umrah-drawing-${name}`}
      {...a11y}
      style={{
        width: "100%",
        maxWidth: width,
        maxHeight: (width * boxHeight) / boxWidth,
        aspectRatio: boxWidth / boxHeight,
        alignSelf: "center",
        direction: "ltr",
      }}>
      <Svg width="100%" height="100%" viewBox={viewBox.join(" ")}>
        {children}
      </Svg>
      {badges.map(({ n, x, y }) => (
        <View
          key={n}
          testID={`umrah-drawing-badge-${n}`}
          style={{
            position: "absolute",
            left: `${((x - minX) / boxWidth) * 100}%`,
            top: `${((y - minY) / boxHeight) * 100}%`,
            marginLeft: -BADGE_RADIUS,
            marginTop: -BADGE_RADIUS,
          }}>
          <NumberBadge n={n} />
        </View>
      ))}
    </View>
  );
};

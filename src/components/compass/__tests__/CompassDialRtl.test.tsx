import React from "react";
import { StyleSheet, type ViewStyle } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { CARDINAL, COMPASS_DIAL_PART, CompassDial } from "@/components/compass/CompassDial";
import { AppDirection } from "@/enums/app";
import { QiblaGuidanceKind, QiblaTurnSide } from "@/enums/compass";
import { onPhone } from "@/test-helpers/nativeSurface";
import type { HostElement } from "@/test-helpers/text";
import { angleDifference } from "@/utils/compass";
import { getQiblaGuidance } from "@/utils/qiblaGuidance";

// Each animated style runs once, so the face's turn can be read from its props.
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (value: unknown) => {
      const ref = jest.requireActual("react").useRef(null);
      if (ref.current === null) {
        const sv = {
          value,
          get: () => sv.value,
          set: (next: unknown) => {
            sv.value = next;
          },
        };
        ref.current = sv;
      }
      return ref.current;
    },
    useAnimatedStyle: (style: () => unknown) => style(),
    withSpring: (value: unknown) => value,
    withTiming: (value: unknown) => value,
  };
});
jest.mock("moti", () => {
  const { View } = jest.requireActual("react-native");
  return { MotiView: View };
});
jest.mock("@/components/ui/theme-color", () => ({ useThemeColor: () => "#123456" }));
jest.mock("@/components/ui/card", () => {
  const { View } = jest.requireActual("react-native");
  return { Card: View };
});
jest.mock("@/components/ui/box", () => {
  const { View } = jest.requireActual("react-native");
  return { Box: View };
});
jest.mock("@/components/ui/text", () => {
  const { Text } = jest.requireActual("react-native");
  return { Text };
});
jest.mock("@/components/ui/icon", () => {
  const { View } = jest.requireActual("react-native");
  return { Icon: View };
});

const SIZE = 300;
const VIEWBOX = 300;

// The seed of the Arabic screenshot, heading 0, and a bearing in each quadrant.
const CASES = [
  { heading: 183, qibla: 176 },
  { heading: 0, qibla: 45 },
  { heading: 0, qibla: 135 },
  { heading: 0, qibla: 225 },
  { heading: 0, qibla: 315 },
  { heading: 30, qibla: 100 },
  { heading: 300, qibla: 200 },
  { heading: 90, qibla: 21 },
] as const;

// The element as the dial wrote it, before any library renders it down.
const find = (testID: string) => screen.getAllByTestId(testID, { includeHiddenElements: true })[0];

const flat = (node: HostElement): ViewStyle =>
  (StyleSheet.flatten(node.props.style) ?? {}) as ViewStyle;

// A view lays out start and end by the nearest direction set on it or above it.
const directionOf = (node: HostElement | null, surface: AppDirection) => {
  for (let at = node; at !== null; at = at.parent) {
    const set = typeof at.type === "string" ? flat(at).direction : undefined;
    if (set === "ltr") return AppDirection.LTR;
    if (set === "rtl") return AppDirection.RTL;
  }
  return surface;
};

/** Where Fabric puts an absolute view's left edge on a `surface` phone. */
const drawnLeft = (node: HostElement, surface: AppDirection, parentWidth: number) => {
  const style = onPhone(flat(node), surface);
  if (typeof style.left === "number") return style.left;
  const start = style.start as number;
  const width = style.width as number;
  return directionOf(node.parent, surface) === AppDirection.LTR
    ? start
    : parentWidth - start - width;
};

const normalise = (degrees: number) => ((degrees % 360) + 360) % 360;

/** The compass bearing of a point on the face, clockwise from the top. */
const bearingOf = (x: number, y: number, centre: number) =>
  normalise((Math.atan2(x - centre, centre - y) * 180) / Math.PI);

/** The face's turn, read from its rotate transform. */
const faceTurn = () => {
  const transform = flat(find(COMPASS_DIAL_PART.FACE)).transform as { rotate: string }[];
  return parseFloat(transform[0].rotate);
};

/** A view on the face, as an angle on the screen from the top. */
const viewAngle = (testID: string, surface: AppDirection) => {
  const node = find(testID);
  const style = flat(node);
  const x = drawnLeft(node, surface, SIZE) + (style.width as number) / 2;
  const y = (style.top as number) + (style.height as number) / 2;
  return normalise(bearingOf(x, y, SIZE / 2) + faceTurn());
};

// SVG draws in its viewBox; Fabric swaps Yoga props, not path data.
const svgAngle = (x: number, y: number) => normalise(bearingOf(x, y, VIEWBOX / 2) + faceTurn());

const numbersIn = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

// The wedge's outer arc runs from its start edge to its end edge.
const wedgeAngle = () => {
  const numbers = numbersIn(find(COMPASS_DIAL_PART.WEDGE).props.d);
  const [mx, my] = numbers.slice(0, 2);
  const [ax, ay] = numbers.slice(7, 9);
  return svgAngle((mx + ax) / 2, (my + ay) / 2);
};

const bearingLineAngle = () => {
  const { x2, y2 } = find(COMPASS_DIAL_PART.BEARING).props;
  return svgAngle(x2, y2);
};

// The triangle renders as a path that starts at its tip.
const northAngle = () => {
  const [x, y] = numbersIn(find(COMPASS_DIAL_PART.NORTH).props.d);
  return svgAngle(x, y);
};

const turnArrow = () => {
  const shown = (testID: string) =>
    screen.queryAllByTestId(testID, { includeHiddenElements: true }).length > 0;
  if (shown(COMPASS_DIAL_PART.ARROW_LEFT)) return QiblaTurnSide.LEFT;
  if (shown(COMPASS_DIAL_PART.ARROW_RIGHT)) return QiblaTurnSide.RIGHT;
  return null;
};

const drawnParts = async (heading: number, qibla: number, surface: AppDirection) => {
  const guidance = getQiblaGuidance({
    heading,
    qiblaDirection: qibla,
    canAlign: true,
    previous: null,
  });
  await render(
    <CompassDial
      size={SIZE}
      heading={heading}
      qiblaDirection={qibla}
      guidance={guidance}
      wedgeHalfWidth={8}
      reduceMotion
      accessibilityLabel="dial"
      translateDirection={(key) => key}
      headingDirection=""
    />
  );
  return {
    north: northAngle(),
    letterN: viewAngle(`${COMPASS_DIAL_PART.LETTER}-${CARDINAL.N}`, surface),
    letterE: viewAngle(`${COMPASS_DIAL_PART.LETTER}-${CARDINAL.E}`, surface),
    letterS: viewAngle(`${COMPASS_DIAL_PART.LETTER}-${CARDINAL.S}`, surface),
    letterW: viewAngle(`${COMPASS_DIAL_PART.LETTER}-${CARDINAL.W}`, surface),
    wedge: wedgeAngle(),
    bearing: bearingLineAngle(),
    marker: viewAngle(COMPASS_DIAL_PART.MARKER, surface),
    arrow: turnArrow(),
  };
};

const close = (actual: number, expected: number) =>
  expect(Math.abs(angleDifference(actual, expected))).toBeLessThan(0.01);

describe("CompassDial geometry on a right-to-left phone", () => {
  describe.each(CASES)("heading $heading, Qibla $qibla", ({ heading, qibla }) => {
    it("draws every part at the same angle in both directions", async () => {
      const ltr = await drawnParts(heading, qibla, AppDirection.LTR);
      const rtl = await drawnParts(heading, qibla, AppDirection.RTL);
      expect(rtl).toEqual(
        Object.fromEntries(
          Object.entries(ltr).map(([part, value]) => [
            part,
            typeof value === "number" ? expect.closeTo(value, 2) : value,
          ])
        )
      );
    });

    it.each([AppDirection.LTR, AppDirection.RTL])(
      "puts each part at its true angle on the screen (%s)",
      async (surface) => {
        const parts = await drawnParts(heading, qibla, surface);
        const qiblaOnScreen = qibla - heading;
        close(parts.north, -heading);
        close(parts.letterN, -heading);
        close(parts.letterE, 90 - heading);
        close(parts.letterS, 180 - heading);
        close(parts.letterW, 270 - heading);
        close(parts.wedge, qiblaOnScreen);
        close(parts.bearing, qiblaOnScreen);
        close(parts.marker, qiblaOnScreen);
      }
    );

    it.each([AppDirection.LTR, AppDirection.RTL])(
      "turns toward the side the marker is on (%s)",
      async (surface) => {
        const parts = await drawnParts(heading, qibla, surface);
        const offset = angleDifference(heading, qibla);
        const guidance = getQiblaGuidance({
          heading,
          qiblaDirection: qibla,
          canAlign: true,
          previous: null,
        });
        if (guidance.kind !== QiblaGuidanceKind.TURN) {
          expect(parts.arrow).toBeNull();
          return;
        }
        expect(parts.arrow).toBe(offset > 0 ? QiblaTurnSide.RIGHT : QiblaTurnSide.LEFT);
        // The marker is right of the top when its screen angle is between 0 and 180.
        const markerRight = normalise(parts.marker) > 0 && normalise(parts.marker) < 180;
        expect(parts.arrow).toBe(markerRight ? QiblaTurnSide.RIGHT : QiblaTurnSide.LEFT);
      }
    );
  });
});

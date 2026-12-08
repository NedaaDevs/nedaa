import React from "react";
import { render, screen } from "@testing-library/react-native";

import { COMPASS_DIAL_PART, CompassDial } from "@/components/compass/CompassDial";
import { QiblaGuidanceKind, QiblaTurnSide } from "@/enums/compass";

// Every shared value the dial makes, in order; the first is the rotation.
const mockSharedValues: { value: unknown }[] = [];

jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: { View },
    // A shared value: a box with a getter, and a setter that takes an updater.
    useSharedValue: (value: unknown) => {
      // One box per mount, as reanimated keeps it.
      const ref = jest.requireActual("react").useRef(null);
      if (ref.current === null) {
        const sv: { value: unknown; get: () => unknown; set: (next: unknown) => void } = {
          value,
          get: () => sv.value,
          set: (next: unknown) => {
            sv.value = typeof next === "function" ? next(sv.value) : next;
          },
        };
        mockSharedValues.push(sv);
        ref.current = sv;
      }
      return ref.current;
    },
    useAnimatedStyle: () => ({}),
    withSpring: (value: unknown) => value,
    withTiming: (value: unknown) => value,
  };
});
jest.mock("moti", () => {
  const { View } = jest.requireActual("react-native");
  return { MotiView: View };
});
jest.mock("@/components/ui/theme-color", () => ({
  useThemeColor: () => "#123456",
}));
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

const baseProps = {
  size: 300,
  heading: 200,
  qiblaDirection: 244,
  guidance: { kind: QiblaGuidanceKind.TURN, side: QiblaTurnSide.RIGHT, degrees: 44 } as const,
  wedgeHalfWidth: 8,
  reduceMotion: true,
  accessibilityLabel: "dial",
  translateDirection: (key: string) => key,
  headingDirection: "SW",
  fontFamily: "IBMPlexSansArabic-Regular",
};

type DialProps = React.ComponentProps<typeof CompassDial>;
const renderDial = (props: Partial<DialProps> = {}) =>
  render(<CompassDial {...baseProps} {...props} />);

// The dial face is hidden from accessibility; queries include hidden nodes.
type SvgNode = { type: string; props: { font: { fontSize: number } }; children: unknown };

const find = (testID: string) =>
  screen.queryAllByTestId(testID, { includeHiddenElements: true })[0] ?? null;
const text = (value: string) =>
  screen.queryAllByText(value, { includeHiddenElements: true }).length > 0;

describe("CompassDial", () => {
  it("draws the Qibla as a wedge with a solid bearing line and the Kaaba on the rim", async () => {
    await renderDial();
    expect(find(COMPASS_DIAL_PART.WEDGE)).not.toBeNull();
    expect(find(COMPASS_DIAL_PART.BEARING)?.props.strokeDasharray).toBeUndefined();
    expect(find(COMPASS_DIAL_PART.MARKER)).not.toBeNull();
  });

  it("draws no wedge and dashes the bearing when the error has no bound", async () => {
    await renderDial({ wedgeHalfWidth: null });
    expect(find(COMPASS_DIAL_PART.WEDGE)).toBeNull();
    expect(find(COMPASS_DIAL_PART.BEARING)?.props.strokeDasharray).toBeDefined();
  });

  it("shows the turn as a physical arrow and the degrees left", async () => {
    await renderDial();
    expect(find(COMPASS_DIAL_PART.ARROW_RIGHT)).not.toBeNull();
    expect(text("\u206644°\u2069")).toBe(true);

    await screen.rerender(
      <CompassDial
        {...baseProps}
        guidance={{ kind: QiblaGuidanceKind.TURN, side: QiblaTurnSide.LEFT, degrees: 36 }}
      />
    );
    expect(find(COMPASS_DIAL_PART.ARROW_LEFT)).not.toBeNull();
    expect(text("\u206636°\u2069")).toBe(true);
  });

  it("points down with no side when the Qibla is behind", async () => {
    await renderDial({ guidance: { kind: QiblaGuidanceKind.AROUND, degrees: 170 } });
    expect(find(COMPASS_DIAL_PART.ARROW_AROUND)).not.toBeNull();
    expect(find(COMPASS_DIAL_PART.ARROW_LEFT)).toBeNull();
    expect(find(COMPASS_DIAL_PART.ARROW_RIGHT)).toBeNull();
  });

  it("lights the ring and shows the Kaaba in the centre when aligned", async () => {
    await renderDial({ heading: 244, guidance: { kind: QiblaGuidanceKind.ALIGNED } });
    expect(find(COMPASS_DIAL_PART.HERO)).not.toBeNull();
    expect(find(COMPASS_DIAL_PART.ALIGNED_RING)).not.toBeNull();
    expect(find(COMPASS_DIAL_PART.MARKER)).toBeNull();
  });

  it("shows the Kaaba without the lit ring when close but not claimable", async () => {
    await renderDial({ heading: 244, guidance: { kind: QiblaGuidanceKind.CLOSE } });
    expect(find(COMPASS_DIAL_PART.HERO)).not.toBeNull();
    expect(find(COMPASS_DIAL_PART.ALIGNED_RING)).toBeNull();
  });

  it("works as a plain compass without a Qibla, showing the heading", async () => {
    await renderDial({ qiblaDirection: null, guidance: null, wedgeHalfWidth: null });
    expect(find(COMPASS_DIAL_PART.WEDGE)).toBeNull();
    expect(find(COMPASS_DIAL_PART.BEARING)).toBeNull();
    expect(find(COMPASS_DIAL_PART.MARKER)).toBeNull();
    expect(text("\u2066200°\u2069")).toBe(true);
    expect(text("SW")).toBe(true);
  });

  it("hides the centre readout while an overlay dims the dial", async () => {
    await renderDial({ qiblaDirection: null, guidance: null, wedgeHalfWidth: null, dimmed: true });
    expect(text("\u2066200°\u2069")).toBe(false);
  });

  it("turns the short way across north", async () => {
    mockSharedValues.length = 0;
    await renderDial({ heading: 350 });
    await screen.rerender(<CompassDial {...baseProps} heading={10} />);
    expect(mockSharedValues[0]?.value).toBe(-370);
  });

  it("keeps the cardinal letters at the smallest text size on a small dial", async () => {
    const size = 150;
    await renderDial({ size });
    // SVG letters are not host Text; the native text node carries the font.
    const sizes: number[] = [];
    const walk = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach(walk);
      const { type, props, children } = node as SvgNode;
      if (type === "RNSVGText") sizes.push(props.font.fontSize);
      walk(children);
    };
    walk(screen.toJSON());
    expect(sizes).toHaveLength(4);
    for (const fontSize of sizes) {
      expect((fontSize * size) / 300).toBeGreaterThanOrEqual(12);
    }
  });

  it("marks north by shape as well as by letter", async () => {
    await renderDial();
    expect(find(COMPASS_DIAL_PART.NORTH)).not.toBeNull();
  });

  it("is one accessible image carrying the label it is given", async () => {
    await renderDial({ accessibilityLabel: "Turn right, 40 degrees" });
    const dial = screen.getByLabelText("Turn right, 40 degrees");
    expect(dial.props.accessibilityRole).toBe("image");
  });
});

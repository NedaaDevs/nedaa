import React from "react";
import { render, screen } from "@testing-library/react-native";

import { CARDINALS, COMPASS_DIAL_PART, CompassDial } from "@/components/compass/CompassDial";
import { QiblaGuidanceKind, QiblaTurnSide } from "@/enums/compass";
import { QIBLA_DIAL_MAX_SIZE } from "@/utils/qiblaDialGeometry";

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
    // Runs the style once, so a test can read the turn each layer is given.
    useAnimatedStyle: (style: () => unknown) => style(),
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
};

type DialProps = React.ComponentProps<typeof CompassDial>;
const renderDial = (props: Partial<DialProps> = {}) =>
  render(<CompassDial {...baseProps} {...props} />);

// The dial face is hidden from accessibility; queries include hidden nodes.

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

  it("draws the centre larger on a large dial, and alike on every smaller one", async () => {
    const heroWidth = async (size: number) => {
      await renderDial({
        size,
        heading: 244,
        guidance: { kind: QiblaGuidanceKind.ALIGNED },
      });
      const [glyph] = find(COMPASS_DIAL_PART.HERO)?.children ?? [];
      await screen.unmount();
      return typeof glyph === "object" ? Number(glyph.props.bbWidth) : 0;
    };
    const phone = await heroWidth(QIBLA_DIAL_MAX_SIZE.COMPACT);
    expect(await heroWidth(QIBLA_DIAL_MAX_SIZE.EXPANDED)).toBe(phone);
    expect(phone).toBeGreaterThan(0);
    expect(await heroWidth(QIBLA_DIAL_MAX_SIZE.EXPANDED * 1.5)).toBe(phone * 1.5);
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
    await renderDial({ size: 150 });
    const sizes = CARDINALS.map(
      ({ key }) =>
        screen.getByText(`compass.directions.${key}`, { includeHiddenElements: true }).props
          .fontSize as number
    );
    for (const fontSize of sizes) expect(fontSize).toBeGreaterThanOrEqual(12);
  });

  it("keeps every cardinal word upright whatever the heading", async () => {
    const words = CARDINALS.map(({ key }) => `compass.directions.${key}`);
    for (const heading of [0, 90, 152, 270]) {
      // One dial at a time, so each heading's turns are its own.
      const { unmount } = await renderDial({ heading });
      // The turn a word is drawn at: the sum of the rotations of the views around it.
      const turns = new Map<string, number>();
      const walk = (node: unknown, turn: number): void => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach((child) => walk(child, turn));
        const { props, children } = node as {
          props: { style?: unknown; content?: unknown };
          children: unknown[] | null;
        };
        // An SVG word is held in its span's content, not as a child string.
        const said = [props.content, ...(children ?? [])];
        const styles = [props.style].flat(Infinity) as { transform?: { rotate?: string }[] }[];
        const own = styles
          .flatMap((style) => style?.transform ?? [])
          .reduce((sum, step) => sum + (step.rotate ? parseFloat(step.rotate) : 0), 0);
        for (const child of said) {
          if (typeof child === "string" && words.includes(child)) turns.set(child, turn + own);
          else if (typeof child !== "string") walk(child, turn + own);
        }
      };
      walk(screen.toJSON(), 0);
      expect([...turns.keys()].sort()).toEqual([...words].sort());
      for (const turn of turns.values()) expect(turn % 360).toBeCloseTo(0);
      await unmount();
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

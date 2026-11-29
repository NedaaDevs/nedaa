import { screen } from "@testing-library/react-native";

import { MoonGlyph } from "@/components/ui/sky-background/MoonGlyph";
import { SKY_PART } from "@/components/ui/sky-background/parts";
import {
  MOON_DISC,
  MOON_DISC_BOX,
  MOON_DISC_PART,
  MOON_GLYPH_VARIANT,
} from "@/constants/MoonPhase";
import { MOON_GLYPH } from "@/constants/Sky";
import { renderWithTheme } from "@/test-helpers/theme";
import { moonPath, moonPhaseFor } from "@/utils/moonPhase";

const hidden = { includeHiddenElements: true };

describe("MoonGlyph", () => {
  it("draws its body and halo at full size by default", async () => {
    await renderWithTheme(<MoonGlyph cx={100} cy={80} phase={0.4} isRTL={false} />);

    expect(screen.getByTestId(SKY_PART.MOON_BODY, hidden).props.r).toBe(MOON_GLYPH.radius);
  });

  // The bowl draws the same moon small: one renderer, two sizes.
  it("draws its body and halo at a scale, still centred where asked", async () => {
    const scale = 12 / MOON_GLYPH.radius;
    await renderWithTheme(<MoonGlyph cx={100} cy={80} phase={0.4} isRTL={false} scale={scale} />);
    const r = MOON_GLYPH.radius * scale;
    const box = 2 * r * MOON_GLYPH.halo.reach;

    expect(screen.getByTestId(SKY_PART.MOON_BODY, hidden).props.r).toBeCloseTo(r);
    expect(screen.getByTestId(SKY_PART.MOON_HALO, hidden).props.r).toBeCloseTo(
      r * MOON_GLYPH.halo.reach
    );
    expect(screen.getByTestId(SKY_PART.MOON, hidden)).toHaveStyle({
      width: box,
      transform: [{ translateX: 100 - box / 2 }, { translateY: 80 - box / 2 }],
    });
  });
});

describe("MoonGlyph disc", () => {
  const { centre, radius } = MOON_DISC_BOX;

  // The lit side is the sky's, so a right-to-left page draws the same disc.
  it.each([false, true])("draws the lit part unmirrored when RTL is %s", async (isRTL) => {
    const phase = moonPhaseFor(4);
    await renderWithTheme(<MoonGlyph variant={MOON_GLYPH_VARIANT.DISC} phase={phase} size={12} />, {
      isRTL,
    });

    const lit = screen.getByTestId(MOON_DISC_PART.LIT, hidden).props.d;
    expect(lit).toBe(moonPath(centre, centre, radius, phase, false));
    expect(lit).not.toBe(moonPath(centre, centre, radius, phase, true));
  });

  it("draws a full outline round the lit part", async () => {
    await renderWithTheme(
      <MoonGlyph variant={MOON_GLYPH_VARIANT.DISC} phase={moonPhaseFor(10)} size={12} />
    );

    const outline = screen.getByTestId(MOON_DISC_PART.OUTLINE, hidden);
    expect(outline.props.r).toBe(radius);
    expect(outline.props.strokeDasharray).toBeUndefined();
    expect(screen.getByTestId(MOON_DISC[MOON_GLYPH_VARIANT.DISC].testID, hidden)).toBeTruthy();
  });

  it("draws the sighting as a dashed outline with nothing lit", async () => {
    await renderWithTheme(<MoonGlyph variant={MOON_GLYPH_VARIANT.SIGHTING} size={12} />);

    expect(screen.getByTestId(MOON_DISC[MOON_GLYPH_VARIANT.SIGHTING].testID, hidden)).toBeTruthy();
    expect(screen.getByTestId(MOON_DISC_PART.OUTLINE, hidden).props.strokeDasharray).toBeTruthy();
    expect(screen.queryByTestId(MOON_DISC_PART.LIT, hidden)).toBeNull();
  });

  it("takes no phase for a sighting, which lights nothing", async () => {
    const phase = moonPhaseFor(29);
    await renderWithTheme(
      // @ts-expect-error A sighting disc has no phase to draw.
      <MoonGlyph variant={MOON_GLYPH_VARIANT.SIGHTING} phase={phase} size={12} />
    );

    expect(screen.queryByTestId(MOON_DISC_PART.LIT, hidden)).toBeNull();
  });
});

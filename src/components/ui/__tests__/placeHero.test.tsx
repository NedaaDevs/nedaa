import { processColor, StyleSheet } from "react-native";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { Theme } from "tamagui";

import { withTiming } from "react-native-reanimated";

import { HERO_NOTE_INK, PLACE_HERO_PART, PlaceHero } from "@/components/ui/place-hero";
import { SCENERY_FADE, SCENERY_PART } from "@/components/ui/place-hero/scenery";
import { PLAIN_HORIZON, TERRAIN_ART } from "@/components/ui/place-hero/terrainArt";
import { SKY_PART } from "@/components/ui/sky-background/parts";
import { LiveSkyContext, useLiveSky } from "@/components/ui/sky-background/useLiveSky";
import { ELEVATION } from "@/constants/Elevation";
import {
  BRIGHTNESS,
  NEDAA_DARK,
  NEDAA_LIGHT,
  PLACE_HERO_PAINT,
  TERRAIN_PAINT,
} from "@/constants/Palette";
import { PLACE_HERO_TONE, type PlaceHeroTone } from "@/constants/PlaceHero";
import { TERRAIN, type Terrain } from "@/constants/Terrain";
import i18n from "@/localization/i18n";
import { fontSizeOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { sceneHorizon, skyScene } from "@/utils/sky";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

let mockReduced = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));

const HERO_SIZE = { width: 350, height: 160 };
const COPY = { kicker: "From your device", title: "Riyadh, Saudi Arabia", subtitle: "Times here" };

/** The page sky's own reading, with tonight's Hijri day for the moon. */
const PageSky = ({ children }: { children: React.ReactNode }) => {
  const sky = useLiveSky();
  return <LiveSkyContext value={{ ...sky, hijriDay: 14 }}>{children}</LiveSkyContext>;
};

const renderHero = async (
  tone: PlaceHeroTone = PLACE_HERO_TONE.DEVICE,
  { dark = false, title = COPY.title, isRTL = false, terrain = null as Terrain | null } = {}
) => {
  const hero = <PlaceHero tone={tone} {...COPY} title={title} terrain={terrain} />;
  await renderWithTheme(dark ? <Theme name="dark">{hero}</Theme> : <PageSky>{hero}</PageSky>, {
    isRTL,
  });
  const frame = screen.getByTestId(PLACE_HERO_PART.FRAME);
  await act(async () =>
    fireEvent(frame, "layout", { nativeEvent: { layout: { x: 0, y: 0, ...HERO_SIZE } } })
  );
  return frame;
};

/** The same hero, now over `terrain`. */
const showTerrain = (terrain: Terrain | null) =>
  screen.rerender(
    <PageSky>
      <PlaceHero tone={PLACE_HERO_TONE.CITY} {...COPY} terrain={terrain} />
    </PageSky>
  );

const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, { includeHiddenElements: true }).props.style);

type HostNode = { props: Record<string, unknown>; children?: (HostNode | string)[] };

/** Every path drawn under a node, with its paint. */
const pathsIn = (node: HostNode): Record<string, unknown>[] => [
  ...(typeof node.props.d === "string" ? [node.props] : []),
  ...(node.children ?? []).flatMap((child) => (typeof child === "string" ? [] : pathsIn(child))),
];

const hidden = { includeHiddenElements: true } as const;
/** A fill as react-native-svg holds it. */
const paintOf = (hex: string) => ({ type: 0, payload: processColor(hex) });
const layer = (testID: string) => screen.queryByTestId(testID, hidden);
const drawn = (testID: string) =>
  pathsIn(screen.getByTestId(testID, hidden) as unknown as HostNode);

beforeEach(() => {
  mockReduced = false;
  jest.mocked(withTiming).mockClear();
});

describe("PlaceHero", () => {
  it("reads as one element: the kicker, the place, then the note", async () => {
    const frame = await renderHero();

    expect(frame).toHaveProp("accessible", true);
    expect(frame).toHaveAccessibleName(
      i18n.t("a11y.join", {
        first: i18n.t("a11y.join", { first: COPY.kicker, second: COPY.title }),
        second: COPY.subtitle,
      })
    );
  });

  it("sets the place on the heading step, the note at the helper size", async () => {
    await renderHero();

    expect(screen.getByText(COPY.title)).toHaveStyle({ fontSize: fontSizeOf("heading") });
    expect(screen.getByText(COPY.subtitle)).toHaveStyle({ fontSize: fontSizeOf("helper") });
  });

  // The light skyline darkens the hero's foot, where the note sits.
  it.each([
    [BRIGHTNESS.LIGHT, false],
    [BRIGHTNESS.DARK, true],
  ])("sets the note's ink for the %s theme", async (brightness, dark) => {
    await renderHero(PLACE_HERO_TONE.DEVICE, { dark });

    expect(screen.getByText(COPY.subtitle)).toHaveStyle({ opacity: HERO_NOTE_INK[brightness] });
  });

  // A long city name wraps; the hero grows to hold it.
  it("lets a long place name wrap onto more lines", async () => {
    const long = "Saint Petersburg, Russian Federation, a long way from here";
    await renderHero(PLACE_HERO_TONE.CITY, { title: long });

    expect(screen.getByText(long).props.numberOfLines).toBeUndefined();
    expect(styleOf(PLACE_HERO_PART.FRAME).height).toBeUndefined();
  });

  it("rounds on the hero radius and rests on e1", async () => {
    await renderHero();

    expect(styleOf(PLACE_HERO_PART.FRAME)).toMatchObject({
      borderTopLeftRadius: 24,
      boxShadow: ELEVATION.e1.boxShadow.light,
    });
  });

  it.each(Object.values(PLACE_HERO_TONE))("paints the %s tint's gradient", async (tone) => {
    await renderHero(tone);

    const paint = String(styleOf(PLACE_HERO_PART.PAINT).experimental_backgroundImage);
    for (const { color, at } of PLACE_HERO_PAINT[tone].light.stops) {
      expect(paint).toContain(`${color.hex} ${at}%`);
    }
  });

  it("paints the dark tint in the dark theme", async () => {
    await renderHero(PLACE_HERO_TONE.CITY, { dark: true });

    const paint = String(styleOf(PLACE_HERO_PART.PAINT).experimental_backgroundImage);
    expect(paint).toContain(PLACE_HERO_PAINT.city.dark.stops[0].color.hex);
  });

  it("draws the skyline at its foot, hidden from the reader", async () => {
    await renderHero();

    expect(screen.queryByTestId(PLACE_HERO_PART.SKYLINE)).toBeNull();
    expect(
      screen.getByTestId(PLACE_HERO_PART.SKYLINE, { includeHiddenElements: true })
    ).toBeTruthy();
  });

  // The page sky holds the one sun or moon; the hero must not add a second.
  it("draws no sun of its own by day", async () => {
    const frame = await renderHero();

    expect(within(frame).queryByTestId(SKY_PART.SUN, { includeHiddenElements: true })).toBeNull();
    expect(within(frame).queryByTestId(SKY_PART.MOON, { includeHiddenElements: true })).toBeNull();
  });

  it("draws no moon of its own in the dark theme", async () => {
    const hero = <PlaceHero tone={PLACE_HERO_TONE.DEVICE} {...COPY} terrain={null} />;
    await renderWithTheme(
      <Theme name="dark">
        <PageSky>{hero}</PageSky>
      </Theme>
    );
    const frame = screen.getByTestId(PLACE_HERO_PART.FRAME);
    await act(async () =>
      fireEvent(frame, "layout", { nativeEvent: { layout: { x: 0, y: 0, ...HERO_SIZE } } })
    );

    expect(within(frame).queryByTestId(SKY_PART.MOON, { includeHiddenElements: true })).toBeNull();
    expect(within(frame).queryByTestId(SKY_PART.SUN, { includeHiddenElements: true })).toBeNull();
  });

  it.each([false, true])("keeps its scenery to the skyline (rtl: %s)", async (isRTL) => {
    await renderHero(PLACE_HERO_TONE.DEVICE, { isRTL });

    expect(
      screen.getByTestId(PLACE_HERO_PART.SCENERY, { includeHiddenElements: true })
    ).toContainElement(
      screen.getByTestId(PLACE_HERO_PART.SKYLINE, { includeHiddenElements: true })
    );
    expect(screen.queryByTestId(SKY_PART.SUN_RAYS, { includeHiddenElements: true })).toBeNull();
  });

  it("has nothing in motion under Reduce Motion", async () => {
    mockReduced = true;
    await renderHero();

    expect(screen.queryByTestId(SKY_PART.SUN_RAYS, { includeHiddenElements: true })).toBeNull();
  });

  it.each([
    ["light", NEDAA_LIGHT, false],
    ["dark", NEDAA_DARK, true],
  ] as const)("sets its copy in the %s theme's ink", async (_theme, palette, dark) => {
    await renderHero(PLACE_HERO_TONE.DEVICE, { dark });

    expect(screen.getByText(COPY.title)).toHaveStyle({ color: palette.fg.hex });
    expect(screen.getByText(COPY.subtitle)).toHaveStyle({ color: palette.fg.hex });
  });

  describe("terrain", () => {
    it("draws a plain horizon while no terrain is known", async () => {
      await renderHero();

      expect(drawn(SCENERY_PART.HORIZON).map(({ d }) => d)).toEqual([PLAIN_HORIZON]);
      expect(layer(SCENERY_PART.TERRAIN)).toBeNull();
    });

    it.each(Object.values(TERRAIN))("draws terrain %s's own art", async (terrain) => {
      await renderHero(PLACE_HERO_TONE.CITY, { terrain });

      const art = TERRAIN_ART[terrain];
      const paths = drawn(SCENERY_PART.TERRAIN).map(({ d }) => d);
      expect(paths).toEqual([
        art.far,
        art.far,
        ...(art.caps ? [art.caps] : []),
        ...art.near.map(({ d }) => d),
      ]);
    });

    it("caps only the snow's peaks", () => {
      const capped = Object.values(TERRAIN).filter((terrain) => TERRAIN_ART[terrain].caps);
      expect(capped).toEqual([TERRAIN.SNOW]);
    });

    it("washes the far land with the page sky's horizon", async () => {
      await renderHero(PLACE_HERO_TONE.CITY, { terrain: TERRAIN.DESERT });

      const [far, wash] = drawn(SCENERY_PART.TERRAIN);
      const paint = TERRAIN_PAINT[BRIGHTNESS.LIGHT];
      expect(far).toMatchObject({
        fill: paintOf(PLACE_HERO_PAINT.city.light.skyline.hex),
        opacity: paint.farInk,
      });
      // The page sky moves with the clock; its alpha is the wash's own.
      expect((wash.fill as { payload: number }).payload >>> 24).toBe(parseInt(paint.wash, 16));
    });

    it("washes with the plain night sky when no page sky is above", async () => {
      await renderHero(PLACE_HERO_TONE.DEVICE, { dark: true, terrain: TERRAIN.SNOW });

      const [, wash, caps] = drawn(SCENERY_PART.TERRAIN);
      const paint = TERRAIN_PAINT[BRIGHTNESS.DARK];
      const sky = sceneHorizon(skyScene(BRIGHTNESS.DARK, undefined));
      expect(wash.fill).toEqual(paintOf(`${sky}${paint.wash}`));
      expect(caps.fill).toEqual(paintOf(paint.caps));
    });

    it("fades the art in over the plain horizon when it arrives", async () => {
      await renderHero(PLACE_HERO_TONE.CITY);
      await showTerrain(TERRAIN.COAST);

      expect(withTiming).toHaveBeenCalledWith(1, SCENERY_FADE);
    });

    it("swaps one art for the next at once", async () => {
      await renderHero(PLACE_HERO_TONE.CITY, { terrain: TERRAIN.DESERT });
      jest.mocked(withTiming).mockClear();
      await showTerrain(TERRAIN.SNOW);

      expect(withTiming).not.toHaveBeenCalled();
      expect(styleOf(SCENERY_PART.TERRAIN).opacity).toBe(1);
      expect(styleOf(SCENERY_PART.HORIZON).opacity).toBe(0);
    });

    it("swaps the art with no fade under Reduce Motion", async () => {
      mockReduced = true;
      await renderHero(PLACE_HERO_TONE.CITY, { terrain: TERRAIN.COAST });

      expect(withTiming).not.toHaveBeenCalled();
      expect(styleOf(SCENERY_PART.TERRAIN).opacity).toBe(1);
      expect(styleOf(SCENERY_PART.HORIZON).opacity).toBe(0);
    });

    it.each([false, true])("draws the art unmirrored (rtl: %s)", async (isRTL) => {
      await renderHero(PLACE_HERO_TONE.CITY, { isRTL, terrain: TERRAIN.MAKKAH });

      expect(styleOf(PLACE_HERO_PART.SCENERY).direction).toBe("ltr");
      expect(layer(SCENERY_PART.TERRAIN)).toBeTruthy();
    });
  });
});

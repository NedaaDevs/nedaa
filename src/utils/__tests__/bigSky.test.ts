import { BIG_SKY } from "@/constants/BigSky";
import { FOCUS_SIZE } from "@/constants/Countdown";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize } from "@/enums/app";
import { WINDOWS, WINDOW_ROWS } from "@/test-helpers/window";
import { bigSky, type BigSkyRoom } from "@/utils/bigSky";

const turned = ({ width, height }: { width: number; height: number }) => ({
  width: height,
  height: width,
});
const at = (window: { width: number; height: number }, room: Partial<BigSkyRoom> = {}) =>
  bigSky({ window, frame: window.width, textScale: 1, folded: false, ...room });

describe("bigSky", () => {
  it.each([
    ["iPad 13", WINDOWS.ipad13],
    ["iPad 13 turned", turned(WINDOWS.ipad13)],
    ["iPad 11", WINDOWS.ipad11],
    ["iPad 11 turned", turned(WINDOWS.ipad11)],
    ["open Duo", turned(WINDOWS.duoInner)],
    ["open Duo upright", WINDOWS.duoInner],
    ["an Android tablet", WINDOWS.tabletAndroid],
    ["an Android tablet turned", turned(WINDOWS.tabletAndroid)],
    ["an open Android fold", WINDOWS.foldEmulator],
    ["an open Android fold turned", turned(WINDOWS.foldEmulator)],
    ["an open, near-square Android fold", WINDOWS.pixelProFold],
  ])("draws on %s", (_, window) => {
    expect(at(window)).not.toBeNull();
  });

  it.each([
    ["a phone", WINDOWS.phone],
    ["a turned phone", turned(WINDOWS.phoneLarge)],
    ["the closed Duo", WINDOWS.duoOuter],
    ["a wide, short window", WINDOWS.freeForm],
    ["half an iPad 11", WINDOWS.ipad11Half],
  ])("leaves %s as it is", (_, window) => {
    expect(at(window)).toBeNull();
  });

  it("leaves a window with a fold across it as it is", () => {
    expect(at(turned(WINDOWS.duoInner), { folded: true })).toBeNull();
  });

  it("needs room for the five cards at the text size", () => {
    const upright = (size: keyof typeof TEXT_SIZE_MULTIPLIERS) =>
      at(WINDOWS.duoInner, { textScale: TEXT_SIZE_MULTIPLIERS[size] });
    expect(upright(TextSize.DEFAULT)).not.toBeNull();
    expect(upright(TextSize.LARGE)).toBeNull();
    expect(
      at(WINDOWS.ipad13, { textScale: TEXT_SIZE_MULTIPLIERS[TextSize.XLARGE] })
    ).not.toBeNull();
  });

  it("measures the frame beside the side tabs, not the window", () => {
    expect(at(WINDOWS.ipad13, { frame: BIG_SKY.leastFrame - 1 })).toBeNull();
    expect(at(WINDOWS.ipad13, { frame: BIG_SKY.leastFrame })).not.toBeNull();
  });

  // Feet at the frame's edge: past a half circle, the rim would bulge beyond them.
  it("keeps the bowl inside the column and no more than a half circle", () => {
    const drawn = WINDOW_ROWS.flatMap((window) => at(window) ?? []);
    expect(drawn.length).toBeGreaterThan(0);
    for (const { column, bowl } of drawn) {
      expect(bowl.width).toBeLessThanOrEqual(column);
      expect(column).toBeLessThanOrEqual(BIG_SKY.column);
      expect(bowl.height).toBeLessThanOrEqual(bowl.width / 2 + BIG_SKY.bowl.footRise);
    }
  });

  // [window, column, card height, large cards, Other Times' columns, brief header]
  it.each([
    ["iPad 13", WINDOWS.ipad13, 940, 148, true, 2, false],
    ["iPad 13 turned", turned(WINDOWS.ipad13), 940, 119, true, 3, true],
    ["iPad 11", WINDOWS.ipad11, 834, 139, true, 2, false],
    ["iPad 11 turned", turned(WINDOWS.ipad11), 940, 104, true, 3, true],
    ["open Duo", turned(WINDOWS.duoInner), 940, 104, true, 3, true],
    ["open Duo upright", WINDOWS.duoInner, 669, 109, false, 2, true],
    ["an Android tablet", WINDOWS.tabletAndroid, 800, 147, false, 2, false],
    ["an open Android fold", WINDOWS.foldEmulator, 674, 104, false, 2, true],
  ])("lays out %s", (_, window, column, minHeight, large, columns, briefHeader) => {
    expect(at(window)).toMatchObject({
      column,
      cards: { minHeight, large },
      otherTimes: { columns },
      briefHeader,
    });
  });

  it("drops to fewer columns and smaller cards as the text grows", () => {
    const textScale = TEXT_SIZE_MULTIPLIERS[TextSize.XLARGE];
    expect(at(WINDOWS.ipad13, { textScale })?.cards.large).toBe(false);
    expect(at(turned(WINDOWS.ipad13), { textScale })?.otherTimes.columns).toBe(2);
  });

  // The gaps come out of the columns' width, so a frame that only just fits loses one.
  it.each(Object.values(TEXT_SIZE_MULTIPLIERS))(
    "keeps Other Times' columns at their least width, gaps included, at text size %f",
    (textScale) => {
      const gap = BIG_SKY.other.gap.points;
      for (let frame = BIG_SKY.leastFrame; frame <= 960; frame += 8) {
        const sky = at({ width: 960, height: 700 }, { frame, textScale });
        if (!sky || sky.otherTimes.columns === 1) continue;
        const { columns } = sky.otherTimes;
        const width = (sky.column - 40 - gap * (columns - 1)) / columns;
        expect(width).toBeGreaterThanOrEqual(BIG_SKY.other.column * textScale);
      }
      expect(at({ width: 960, height: 700 }, { frame: 880 })?.otherTimes.columns).toBe(2);
    }
  );

  it("sets the largest count only where the bowl holds it", () => {
    expect(at(WINDOWS.ipad13)?.focus).toBe(FOCUS_SIZE.LARGE);
    expect(at(turned(WINDOWS.ipad13))?.focus).toBe(FOCUS_SIZE.LARGE);
    expect(at(turned(WINDOWS.duoInner))?.focus).toBe(FOCUS_SIZE.MEDIUM);
    expect(at(WINDOWS.ipad13, { textScale: TEXT_SIZE_MULTIPLIERS[TextSize.XLARGE] })?.focus).toBe(
      FOCUS_SIZE.MEDIUM
    );
  });
});

import { EnginePageSize } from "@/enums/quranReader";
import { engineReaderLayout } from "@/hooks/useEngineReaderLayout";
import {
  ENGINE_MIN_LINE_HEIGHT,
  ENGINE_PAGE_ASPECT,
  ENGINE_PAGE_FOOTER,
  ENGINE_PAGE_HEADER,
  defaultEnginePageSize,
  enginePageBox,
  enginePageFrame,
  enginePagePlace,
  enginePageScrolls,
  engineLineHeight,
} from "@/utils/enginePageBox";
import { ReaderLayoutMode, SPREAD_TOP_PAD } from "@/utils/readerSpread";

type Window = {
  name: string;
  width: number;
  height: number;
  top: number;
  bottom: number;
  side: number;
  isPad: boolean;
};

const turned = (w: Window, insets: Pick<Window, "top" | "bottom" | "side">): Window => ({
  ...w,
  ...insets,
  name: `${w.name} landscape`,
  width: w.height,
  height: w.width,
});

const UPRIGHT: readonly Window[] = [
  { name: "iPhone 17", width: 402, height: 874, top: 62, bottom: 34, side: 0, isPad: false },
  {
    name: "iPhone 17 Pro Max",
    width: 440,
    height: 956,
    top: 62,
    bottom: 34,
    side: 0,
    isPad: false,
  },
  { name: "iPhone Duo outer", width: 466, height: 678, top: 47, bottom: 21, side: 0, isPad: false },
  { name: "iPhone Duo inner", width: 626, height: 890, top: 24, bottom: 20, side: 0, isPad: false },
  { name: "iPad mini", width: 744, height: 1133, top: 24, bottom: 20, side: 0, isPad: true },
  { name: "iPad Pro 11", width: 834, height: 1210, top: 24, bottom: 20, side: 0, isPad: true },
  { name: "iPad Pro 13", width: 1032, height: 1376, top: 24, bottom: 20, side: 0, isPad: true },
];

// A phone turned loses its status bar and keeps the home bar beside the notch.
const PHONE_SIDEWAYS = { top: 0, bottom: 21, side: 62 };
const LARGE_SIDEWAYS = { top: 24, bottom: 20, side: 0 };

const WINDOWS: readonly Window[] = UPRIGHT.flatMap((w) => [
  { ...w, name: `${w.name} portrait` },
  turned(w, Math.min(w.width, w.height) < 600 ? PHONE_SIDEWAYS : LARGE_SIDEWAYS),
]);

// Each window through the reader's own composition, at the size a reader
// gets before picking one.
const fitOf = (w: Window) => {
  const layout = engineReaderLayout(
    { width: w.width, height: w.height },
    {
      isPad: w.isPad,
      insets: { top: w.top, bottom: w.bottom, left: w.side, right: w.side },
      twoPages: true,
    }
  );
  const place = enginePagePlace({
    mode: layout.mode,
    isLarge: layout.isLarge,
    frame: { width: w.width - 2 * w.side, height: w.height - w.top },
    bottomInset: w.bottom,
  });
  const preset = defaultEnginePageSize(place);
  const frame = enginePageFrame({ ...place, size: preset });
  // What the screen keeps for itself above and below the page.
  const chrome =
    w.top +
    (layout.isLarge ? SPREAD_TOP_PAD : 0) +
    ENGINE_PAGE_HEADER +
    ENGINE_PAGE_FOOTER +
    w.bottom;
  return { layout, place, preset, frame, chrome, whole: enginePageBox(place) };
};

// The size each window opens on, and whether its page scrolls there. On a
// phone both sizes are one whole page, fitted to the narrower bound.
const EXPECTED: Record<string, { preset: EnginePageSize; scrolls: boolean }> = {
  "iPhone 17 portrait": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPhone 17 landscape": { preset: EnginePageSize.LARGER, scrolls: false },
  "iPhone 17 Pro Max portrait": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPhone 17 Pro Max landscape": { preset: EnginePageSize.LARGER, scrolls: false },
  "iPhone Duo outer portrait": { preset: EnginePageSize.LARGER, scrolls: false },
  "iPhone Duo outer landscape": { preset: EnginePageSize.LARGER, scrolls: false },
  "iPhone Duo inner portrait": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPhone Duo inner landscape": { preset: EnginePageSize.LARGER, scrolls: true },
  "iPad mini portrait": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPad mini landscape": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPad Pro 11 portrait": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPad Pro 11 landscape": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPad Pro 13 portrait": { preset: EnginePageSize.WHOLE, scrolls: false },
  "iPad Pro 13 landscape": { preset: EnginePageSize.WHOLE, scrolls: false },
};

describe("the page a reader gets before picking a size", () => {
  it("covers every window in the table", () => {
    expect(WINDOWS.map((w) => w.name).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(WINDOWS)("$name opens on its expected size", (w) => {
    const { preset, frame } = fitOf(w);
    expect({ preset, scrolls: enginePageScrolls(frame) }).toEqual(EXPECTED[w.name]);
  });

  it.each(WINDOWS.filter((w) => !enginePageScrolls(fitOf(w).frame)))(
    "$name shows the whole page inside the window",
    (w) => {
      const { frame, chrome } = fitOf(w);
      expect(frame.view).toEqual(frame.shown);
      expect(frame.view.h + chrome).toBeLessThanOrEqual(w.height);
    }
  );

  // A phone's view spans the screen and the engine fits the page inside it.
  it.each(WINDOWS.filter((w) => fitOf(w).layout.mode !== ReaderLayoutMode.PHONE))(
    "$name keeps the printed proportions",
    (w) => {
      const { frame } = fitOf(w);
      // The page spans its view at its own spacing, which only opens up.
      expect(frame.view.w * ENGINE_PAGE_ASPECT).toBeLessThanOrEqual(frame.view.h + 1);
      expect(frame.view.w * ENGINE_PAGE_ASPECT).toBeGreaterThan(frame.view.h - ENGINE_PAGE_ASPECT);
    }
  );

  it.each(WINDOWS.filter((w) => fitOf(w).layout.mode === ReaderLayoutMode.PHONE))(
    "$name shows one whole page at either size",
    (w) => {
      const { place, frame } = fitOf(w);
      for (const size of Object.values(EnginePageSize)) {
        expect(enginePageFrame({ ...place, size })).toEqual(frame);
      }
    }
  );

  it.each(WINDOWS.filter((w) => fitOf(w).layout.mode !== ReaderLayoutMode.PHONE))(
    "$name opens whole exactly where a whole page's lines reach the floor",
    (w) => {
      const { preset, whole } = fitOf(w);
      const readable = engineLineHeight(whole) >= ENGINE_MIN_LINE_HEIGHT;
      expect(preset === EnginePageSize.WHOLE).toBe(readable);
    }
  );

  it.each(WINDOWS.filter((w) => fitOf(w).preset === EnginePageSize.LARGER))(
    "$name opens larger only where a whole page would fall under the floor",
    (w) => {
      expect(engineLineHeight(fitOf(w).whole)).toBeLessThan(ENGINE_MIN_LINE_HEIGHT);
    }
  );

  it("sets the floor at a full-width page on a 360 pt phone", () => {
    const line = (w: number) => engineLineHeight({ w, h: Math.ceil(w * ENGINE_PAGE_ASPECT) });
    expect(line(360)).toBeGreaterThanOrEqual(ENGINE_MIN_LINE_HEIGHT);
    expect(line(357)).toBeLessThan(ENGINE_MIN_LINE_HEIGHT);
  });
});

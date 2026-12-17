import { renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import { SpreadPreference } from "@/enums/quran";
import {
  engineReaderLayout,
  engineTwoPagesOffered,
  useEngineReaderLayout,
  useEngineTwoPagesOffered,
  type EngineReaderDevice,
} from "@/hooks/useEngineReaderLayout";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { enginePageBox, enginePagePlace } from "@/utils/enginePageBox";
import { ReaderLayoutMode, resolveReaderLayout } from "@/utils/readerSpread";

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const bars = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0 });
const BARS = bars(24, 20);

// Real windows in pt/dp, with the insets around the reader.
const WINDOWS = [
  { name: "iPhone 17 upright", width: 393, height: 852, ...bars(59, 34), isPad: false },
  { name: "iPhone 17 sideways", width: 852, height: 393, ...bars(0, 21), isPad: false },
  { name: "iPhone Duo outer", width: 466, height: 678, ...bars(47, 21), isPad: false },
  { name: "iPhone Duo inner upright", width: 669, height: 951, ...BARS, isPad: false },
  { name: "iPhone Duo inner sideways", width: 951, height: 669, ...BARS, isPad: false },
  { name: "Pixel Fold inner upright", width: 701, height: 841, ...bars(24, 0), isPad: false },
  { name: "Pixel Fold inner sideways", width: 841, height: 701, ...bars(24, 0), isPad: false },
  { name: "Pixel Fold half split", width: 420, height: 701, ...bars(24, 0), isPad: false },
  { name: "8-inch tablet upright", width: 601, height: 962, ...bars(24, 48), isPad: false },
  { name: "8-inch tablet sideways", width: 962, height: 601, ...bars(24, 48), isPad: false },
  { name: "7-inch tablet sideways", width: 1024, height: 600, ...bars(24, 48), isPad: false },
  { name: "10-inch tablet sideways", width: 1280, height: 800, ...bars(24, 48), isPad: false },
  { name: "Desktop window", width: 1366, height: 768, ...NO_INSETS, isPad: false },
  { name: "iPad Pro 11 portrait", width: 834, height: 1210, ...BARS, isPad: true },
  { name: "iPad Pro 11 landscape", width: 1210, height: 834, ...BARS, isPad: true },
  { name: "iPad 13 portrait", width: 1032, height: 1376, ...BARS, isPad: true },
  { name: "iPad 13 landscape", width: 1376, height: 1032, ...BARS, isPad: true },
  { name: "iPad Pro 11 half split", width: 597, height: 834, ...BARS, isPad: true },
  { name: "iPad 13 two-thirds split", width: 900, height: 1032, ...BARS, isPad: true },
] as const;
type TestWindow = (typeof WINDOWS)[number];

const sizeOf = (w: TestWindow) => ({ width: w.width, height: w.height });
const deviceOf = (w: TestWindow, twoPages: boolean): EngineReaderDevice => ({
  isPad: w.isPad,
  insets: { top: w.top, bottom: w.bottom, left: w.left, right: w.right },
  twoPages,
});
const layoutOf = (w: TestWindow, twoPages: boolean) =>
  engineReaderLayout(sizeOf(w), deviceOf(w, twoPages));
// What the reader showed before the choice: the automatic rule, and a
// spread on a sideways iPad that would show one page.
const formerLayoutOf = (w: TestWindow) => {
  const auto = resolveReaderLayout({ ...sizeOf(w), spreadPreference: SpreadPreference.AUTO });
  return w.isPad && auto.mode === ReaderLayoutMode.SINGLE && auto.isLandscape
    ? { ...auto, mode: ReaderLayoutMode.SPREAD }
    : auto;
};
const named = (name: TestWindow["name"]) => WINDOWS.find((w) => w.name === name)!;

const mockWindow = { width: 0, height: 0, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 3 }),
}));
let mockInsets = NO_INSETS;
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));

// The hook reads the device kind from the platform.
const realOS = Platform.OS;
const realIsPad = Object.getOwnPropertyDescriptor(Platform, "isPad");
const onDevice = (isPad: boolean) => {
  Platform.OS = PlatformType.IOS;
  Object.defineProperty(Platform, "isPad", { configurable: true, get: () => isPad });
};

const inWindow = (w: TestWindow, fontScale = 1) => {
  Object.assign(mockWindow, { width: w.width, height: w.height, fontScale });
  mockInsets = deviceOf(w, true).insets;
  onDevice(w.isPad);
};

afterEach(() => {
  useQuranStore.setState({ spreadPreference: SpreadPreference.AUTO });
  useQuranReaderStore.setState({ twoPages: true });
  mockInsets = NO_INSETS;
  Platform.OS = realOS;
  if (realIsPad) Object.defineProperty(Platform, "isPad", realIsPad);
  else Reflect.deleteProperty(Platform, "isPad");
});

describe("engineReaderLayout", () => {
  it.each(WINDOWS.filter((w) => w.isPad))(
    "keeps an iPad as it was, whatever the choice: $name",
    (w) => {
      expect(layoutOf(w, true)).toEqual(formerLayoutOf(w));
      expect(layoutOf(w, false)).toEqual(formerLayoutOf(w));
      expect(engineTwoPagesOffered(sizeOf(w), deviceOf(w, true))).toBe(false);
    }
  );

  it.each([
    "iPhone 17 upright",
    "iPhone 17 sideways",
    "iPhone Duo outer",
    "iPhone Duo inner upright",
    "Pixel Fold half split",
    "8-inch tablet upright",
  ] as const)("keeps one page, with no choice, where two do not fit: %s", (name) => {
    const w = named(name);
    expect(layoutOf(w, true)).toEqual(formerLayoutOf(w));
    expect(layoutOf(w, false)).toEqual(formerLayoutOf(w));
    expect(engineTwoPagesOffered(sizeOf(w), deviceOf(w, true))).toBe(false);
  });

  it.each([
    "iPhone Duo inner sideways",
    "Pixel Fold inner sideways",
    "8-inch tablet sideways",
    "7-inch tablet sideways",
  ] as const)("shows two pages wherever two fit at full size, or one by choice: %s", (name) => {
    const w = named(name);
    expect(formerLayoutOf(w).mode).toBe(ReaderLayoutMode.SINGLE);
    expect(engineTwoPagesOffered(sizeOf(w), deviceOf(w, true))).toBe(true);
    expect(layoutOf(w, true)).toEqual({ ...formerLayoutOf(w), mode: ReaderLayoutMode.SPREAD });
    expect(layoutOf(w, false)).toEqual(formerLayoutOf(w));
  });

  it.each(["Pixel Fold inner upright", "10-inch tablet sideways", "Desktop window"] as const)(
    "lets the choice keep one page where the automatic rule paired them: %s",
    (name) => {
      const w = named(name);
      expect(formerLayoutOf(w).mode).toBe(ReaderLayoutMode.SPREAD);
      expect(engineTwoPagesOffered(sizeOf(w), deviceOf(w, true))).toBe(true);
      expect(layoutOf(w, true)).toEqual(formerLayoutOf(w));
      expect(layoutOf(w, false).mode).toBe(ReaderLayoutMode.SINGLE);
    }
  );

  // Legible: each page of the pair is as large as the one page shown before.
  it.each([
    "iPhone Duo inner sideways",
    "Pixel Fold inner sideways",
    "8-inch tablet sideways",
    "7-inch tablet sideways",
  ] as const)("pairs pages at the size of one page alone: %s", (name) => {
    const w = named(name);
    const pageIn = (mode: ReaderLayoutMode) =>
      enginePageBox(
        enginePagePlace({
          mode,
          isLarge: true,
          frame: { width: w.width, height: w.height - w.top },
          bottomInset: w.bottom,
        })
      );
    expect(pageIn(ReaderLayoutMode.SPREAD)).toEqual(pageIn(ReaderLayoutMode.SINGLE));
  });

  it("pairs pages only where each is as large as one page alone", () => {
    const duo = named("iPhone Duo inner sideways");
    // Insets that leave the half narrower than a full-height page.
    const cramped = { ...deviceOf(duo, true), insets: { ...BARS, left: 120, right: 120 } };
    expect(engineTwoPagesOffered(sizeOf(duo), cramped)).toBe(false);
    expect(engineReaderLayout(sizeOf(duo), cramped).mode).toBe(ReaderLayoutMode.SINGLE);
  });
});

describe("useEngineReaderLayout", () => {
  it.each(WINDOWS)("lays out by the window, the insets and the choice: $name", async (w) => {
    inWindow(w);
    expect((await renderHook(() => useEngineReaderLayout())).result.current).toEqual(
      layoutOf(w, true)
    );
    useQuranReaderStore.setState({ twoPages: false });
    expect((await renderHook(() => useEngineReaderLayout())).result.current).toEqual(
      layoutOf(w, false)
    );
  });

  it.each(WINDOWS)("offers the choice where two pages fit: $name", async (w) => {
    inWindow(w);
    expect((await renderHook(() => useEngineTwoPagesOffered())).result.current).toBe(
      engineTwoPagesOffered(sizeOf(w), deviceOf(w, true))
    );
  });

  it("reads the page, not the text size: two pages at the largest text", async () => {
    inWindow(named("iPhone Duo inner sideways"), 3.1);
    expect((await renderHook(() => useEngineReaderLayout())).result.current.mode).toBe(
      ReaderLayoutMode.SPREAD
    );
  });

  it("ignores the Classic reader's stored two-page Off and keeps it stored", async () => {
    useQuranStore.setState({ spreadPreference: SpreadPreference.OFF });
    inWindow(named("iPad Pro 11 landscape"));
    expect((await renderHook(() => useEngineReaderLayout())).result.current.mode).toBe(
      ReaderLayoutMode.SPREAD
    );
    expect(useQuranStore.getState().spreadPreference).toBe(SpreadPreference.OFF);
  });

  it("ignores the Classic reader's stored two-page On where it would pair the pages", async () => {
    useQuranStore.setState({ spreadPreference: SpreadPreference.ON });
    inWindow(named("iPhone Duo inner upright"));
    expect((await renderHook(() => useEngineReaderLayout())).result.current.mode).toBe(
      ReaderLayoutMode.SINGLE
    );
  });
});

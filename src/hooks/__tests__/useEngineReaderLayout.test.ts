import { renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import { SpreadPreference } from "@/enums/quran";
import { engineReaderLayout, useEngineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { useQuranStore } from "@/stores/quran";
import { ReaderLayoutMode, resolveReaderLayout } from "@/utils/readerSpread";

const WINDOWS = [
  { name: "iPhone SE", width: 375, height: 667, isPad: false },
  { name: "iPhone Pro Max", width: 430, height: 932, isPad: false },
  { name: "iPhone Duo outer", width: 466, height: 678, isPad: false },
  { name: "iPhone Duo inner", width: 669, height: 951, isPad: false },
  { name: "iPad mini portrait", width: 744, height: 1133, isPad: true },
  { name: "iPad mini landscape", width: 1133, height: 744, isPad: true },
  { name: "iPad Pro 11 landscape", width: 1194, height: 834, isPad: true },
  { name: "Pixel Fold inner portrait", width: 701, height: 841, isPad: false },
] as const;

const mockWindow = { width: 0, height: 0 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 3, fontScale: 1 }),
}));

// The hook reads the device kind from the platform.
const realOS = Platform.OS;
const realIsPad = Object.getOwnPropertyDescriptor(Platform, "isPad");
const onDevice = (isPad: boolean) => {
  Platform.OS = PlatformType.IOS;
  Object.defineProperty(Platform, "isPad", { configurable: true, get: () => isPad });
};

const layoutIn = async (width: number, height: number, isPad = false) => {
  Object.assign(mockWindow, { width, height });
  onDevice(isPad);
  return (await renderHook(() => useEngineReaderLayout())).result.current;
};

afterEach(() => {
  useQuranStore.setState({ spreadPreference: SpreadPreference.AUTO });
  Platform.OS = realOS;
  if (realIsPad) Object.defineProperty(Platform, "isPad", realIsPad);
  else Reflect.deleteProperty(Platform, "isPad");
});

describe("useEngineReaderLayout", () => {
  it.each(WINDOWS)("lays out by the window and the device: $name", async (w) => {
    expect(await layoutIn(w.width, w.height, w.isPad)).toEqual(
      engineReaderLayout({ width: w.width, height: w.height }, w.isPad)
    );
  });

  it.each(WINDOWS.filter((w) => !w.isPad))(
    "is the automatic choice off an iPad: $name",
    async ({ width, height }) => {
      expect(await layoutIn(width, height)).toEqual(
        resolveReaderLayout({ width, height, spreadPreference: SpreadPreference.AUTO })
      );
    }
  );

  it("pairs the pages of a sideways iPad mini, which the automatic choice shows alone", async () => {
    expect((await layoutIn(1133, 744, true)).mode).toBe(ReaderLayoutMode.SPREAD);
    expect((await layoutIn(1133, 744, false)).mode).toBe(ReaderLayoutMode.SINGLE);
  });

  it("ignores a stored two-page Off and keeps it stored", async () => {
    useQuranStore.setState({ spreadPreference: SpreadPreference.OFF });
    expect((await layoutIn(1194, 834, true)).mode).toBe(ReaderLayoutMode.SPREAD);
    expect(useQuranStore.getState().spreadPreference).toBe(SpreadPreference.OFF);
  });

  it("ignores a stored two-page On where it would pair the pages", async () => {
    useQuranStore.setState({ spreadPreference: SpreadPreference.ON });
    // The automatic choice keeps one page here; the stored preference would pair them.
    expect((await layoutIn(1133, 744, false)).mode).toBe(ReaderLayoutMode.SINGLE);
  });
});

describe("engineReaderLayout", () => {
  it("pairs the pages of a sideways iPad mini", () => {
    expect(engineReaderLayout({ width: 1133, height: 744 }, true).mode).toBe(
      ReaderLayoutMode.SPREAD
    );
  });

  it("keeps one page on an upright iPad mini", () => {
    expect(engineReaderLayout({ width: 744, height: 1133 }, true).mode).toBe(
      ReaderLayoutMode.SINGLE
    );
  });

  it.each([
    { name: "open iPhone Duo", width: 951, height: 669 },
    { name: "sideways fold", width: 841, height: 701 },
  ])("keeps one page on a sideways screen that is not an iPad: $name", ({ width, height }) => {
    expect(engineReaderLayout({ width, height }, false)).toEqual(
      resolveReaderLayout({ width, height, spreadPreference: SpreadPreference.AUTO })
    );
  });
});

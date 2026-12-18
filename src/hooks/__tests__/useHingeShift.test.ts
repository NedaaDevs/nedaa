import { renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";

import { PlatformType, type PlatformTypeValue } from "@/enums/app";
import { ReaderViewMode, ScrollDirection } from "@/enums/quran";
import { EnginePageSize } from "@/enums/quranReader";
import { useHingeShift } from "@/hooks/useHingeShift";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { WINDOWS } from "@/test-helpers/window";

// Apple's side column on the Duo's open screen, while the status bar shows.
const COLUMN = 84;
const mockInsets = { top: 0, right: 0, bottom: 21, left: 0 };
const mockWindow = { width: 0, height: 0, scale: 3, fontScale: 1 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("@/test-helpers/safeAreaMock"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const originalOS = Platform.OS;
const setOS = (os: PlatformTypeValue | typeof Platform.OS) =>
  Object.defineProperty(Platform, "OS", { configurable: true, get: () => os });

const shiftWhen = async (a: {
  column?: "left" | "right";
  spread?: boolean;
  size?: EnginePageSize;
  mode?: ReaderViewMode;
  os?: PlatformTypeValue;
}) => {
  setOS(a.os ?? PlatformType.IOS);
  if (a.column) mockInsets[a.column] = COLUMN;
  useQuranReaderStore.setState({ pageSize: a.size ?? EnginePageSize.WHOLE });
  useQuranStore.setState({
    readerMode: a.mode ?? ReaderViewMode.MADINAH,
    scrollDirection: ScrollDirection.HORIZONTAL,
  });
  const { result } = await renderHook(() => useHingeShift(a.spread ?? true));
  return result.current;
};

describe("useHingeShift", () => {
  beforeEach(() => {
    const { width, height } = WINDOWS.duoInner;
    Object.assign(mockWindow, { width: height, height: width });
    Object.assign(mockInsets, { left: 0, right: 0 });
  });
  afterEach(() => setOS(originalOS));

  it("centres two whole pages on the window, whichever side the column is", async () => {
    expect(await shiftWhen({ column: "right" })).toBe(COLUMN / 2);
    mockInsets.right = 0;
    expect(await shiftWhen({ column: "left" })).toBe(-COLUMN / 2);
  });

  it.each([
    ["no column", { column: undefined }],
    ["one page", { spread: false }],
    ["text", { mode: ReaderViewMode.TEXT }],
    ["Android", { os: PlatformType.ANDROID }],
  ])("stays put with %s", async (_name, given) => {
    expect(await shiftWhen({ column: "right", ...given })).toBe(0);
  });

  // Larger pages span the room, so any move would push one past its edge.
  it("keeps larger pages inside the room", async () => {
    const shift = await shiftWhen({ column: "right", size: EnginePageSize.LARGER });
    expect(Math.abs(shift)).toBeLessThanOrEqual(1);
  });
});

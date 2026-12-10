import { renderHook } from "@testing-library/react-native";

import { SpreadPreference } from "@/enums/quran";
import { useEngineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { useQuranStore } from "@/stores/quran";
import { ReaderLayoutMode, resolveReaderLayout } from "@/utils/readerSpread";

const WINDOWS = [
  { name: "iPhone SE", width: 375, height: 667 },
  { name: "iPhone Pro Max", width: 430, height: 932 },
  { name: "iPhone Duo outer", width: 466, height: 678 },
  { name: "iPhone Duo inner", width: 669, height: 951 },
  { name: "iPad mini portrait", width: 744, height: 1133 },
  { name: "iPad Pro 11 landscape", width: 1194, height: 834 },
  { name: "Pixel Fold inner portrait", width: 701, height: 841 },
] as const;

const mockWindow = { width: 0, height: 0 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ ...mockWindow, scale: 3, fontScale: 1 }),
}));

const layoutIn = async (width: number, height: number) => {
  Object.assign(mockWindow, { width, height });
  return (await renderHook(() => useEngineReaderLayout())).result.current;
};

afterEach(() => {
  useQuranStore.setState({ spreadPreference: SpreadPreference.AUTO });
});

describe("useEngineReaderLayout", () => {
  it.each(WINDOWS)("lays out as the automatic choice: $name", async ({ width, height }) => {
    expect(await layoutIn(width, height)).toEqual(
      resolveReaderLayout({ width, height, spreadPreference: SpreadPreference.AUTO })
    );
  });

  it("ignores a stored two-page Off and keeps it stored", async () => {
    useQuranStore.setState({ spreadPreference: SpreadPreference.OFF });
    expect((await layoutIn(1194, 834)).mode).toBe(ReaderLayoutMode.SPREAD);
    expect(useQuranStore.getState().spreadPreference).toBe(SpreadPreference.OFF);
  });

  it("ignores a stored two-page On on a phone", async () => {
    useQuranStore.setState({ spreadPreference: SpreadPreference.ON });
    expect((await layoutIn(430, 932)).mode).toBe(ReaderLayoutMode.PHONE);
  });
});

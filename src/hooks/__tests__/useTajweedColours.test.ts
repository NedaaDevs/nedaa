import { act, renderHook, waitFor } from "@testing-library/react-native";

import { MushafVersion } from "@/enums/quran";
import { useTajweedColours } from "@/hooks/useTajweedColours";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const mockData = { tajweed: true };
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: { hasTajweed: () => mockData.tajweed, subscribe: () => () => {} },
}));

beforeEach(() => {
  mockData.tajweed = true;
  useQuranReaderStore.setState({ tajweedColours: null });
});

describe("useTajweedColours", () => {
  it("starts on for a reader of the tajweed edition", async () => {
    useQuranStore.setState({ currentVersion: MushafVersion.V4 });
    const { result } = await renderHook(() => useTajweedColours());

    expect(result.current.on).toBe(true);
  });

  it("starts off for a reader of an edition without tajweed", async () => {
    useQuranStore.setState({ currentVersion: MushafVersion.V2 });
    const { result } = await renderHook(() => useTajweedColours());

    expect(result.current.on).toBe(false);
  });

  it("keeps the reader's choice over the edition", async () => {
    useQuranStore.setState({ currentVersion: MushafVersion.V4 });
    const { result } = await renderHook(() => useTajweedColours());

    await act(() => result.current.setOn(false));

    expect(result.current.on).toBe(false);
    expect(useQuranReaderStore.getState().tajweedColours).toBe(false);
  });

  it("stays off and unavailable while the installed pages carry no tajweed", async () => {
    mockData.tajweed = false;
    useQuranReaderStore.setState({ tajweedColours: true });
    const { result } = await renderHook(() => useTajweedColours());

    expect(result.current.on).toBe(false);
    expect(result.current.available).toBe(false);
  });

  it("saves the start once, so a later edition change keeps it", async () => {
    useQuranStore.setState({ currentVersion: MushafVersion.V4 });
    const { result } = await renderHook(() => useTajweedColours());
    await waitFor(() => expect(useQuranReaderStore.getState().tajweedColours).toBe(true));

    await act(() => useQuranStore.setState({ currentVersion: MushafVersion.V1 }));

    expect(useQuranReaderStore.getState().tajweedColours).toBe(true);
    expect(result.current.on).toBe(true);
  });

  it("saves off for a reader of an edition without tajweed", async () => {
    useQuranStore.setState({ currentVersion: MushafVersion.V1 });
    await renderHook(() => useTajweedColours());

    await waitFor(() => expect(useQuranReaderStore.getState().tajweedColours).toBe(false));
  });
});

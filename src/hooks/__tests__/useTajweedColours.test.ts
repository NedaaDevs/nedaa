import { act, renderHook } from "@testing-library/react-native";

import { MushafVersion } from "@/enums/quran";
import { useTajweedColours } from "@/hooks/useTajweedColours";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

beforeEach(() => {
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
});

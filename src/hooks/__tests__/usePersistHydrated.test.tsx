import { act, renderHook } from "@testing-library/react-native";

import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import { usePreferencesStore } from "@/stores/preferences";
import { holdHydration } from "@/test-helpers/hydration";
import { reportPersistUnreadable } from "@/utils/persistRead";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

describe("usePersistHydrated", () => {
  it("is false while the store reads its record, and true once the read lands", async () => {
    const hold = holdHydration(usePreferencesStore);
    const { result } = await renderHook(() => usePersistHydrated(usePreferencesStore.persist));
    expect(result.current).toBe(false);

    await act(() => hold.land());
    expect(result.current).toBe(true);
    hold.restore();
  });

  it("is true once a store reports that its record could not be read", async () => {
    const persist = { hasHydrated: () => false, onFinishHydration: () => () => {} };
    const { result } = await renderHook(() => usePersistHydrated(persist));
    expect(result.current).toBe(false);

    await act(async () => reportPersistUnreadable(persist));
    expect(result.current).toBe(true);
  });
});

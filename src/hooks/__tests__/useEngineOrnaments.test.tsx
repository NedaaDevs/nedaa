import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useEngineOrnaments, useOrnamentsInstalled } from "@/hooks/useEngineOrnaments";

type MockLoad = (set: { id: number; free: jest.Mock }) => void;
const mockLoads: MockLoad[] = [];
const mockLoaded: string[] = [];
jest.mock("@quran.ws/qvp-react-native", () => ({
  QvpOrnaments: {
    load: (uri: string) => {
      mockLoaded.push(uri);
      return new Promise((resolve) => mockLoads.push(resolve));
    },
  },
}));
let mockUri = "";
const mockListeners = new Set<() => void>();
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    ornamentsUri: () => mockUri,
    subscribe: (listener: () => void) => {
      mockListeners.add(listener);
      return () => void mockListeners.delete(listener);
    },
  },
}));
const lands = (uri: string) =>
  act(async () => {
    mockUri = uri;
    mockListeners.forEach((l) => l());
  });
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const ornamentSet = (id: number) => ({ id, free: jest.fn(async () => undefined) });

beforeEach(() => {
  mockUri = "file:///v1/ornaments.qvo";
  mockLoads.length = 0;
  mockLoaded.length = 0;
});

describe("useOrnamentsInstalled", () => {
  it("turns true when the file lands, and loads no set for it", async () => {
    mockUri = "";
    const { result } = await renderHook(() => useOrnamentsInstalled());
    expect(result.current).toBe(false);
    await lands("file:///v2/ornaments.qvo");
    expect(result.current).toBe(true);
    expect(mockLoaded).toEqual([]);
  });
});

describe("useEngineOrnaments", () => {
  it("loads nothing until a file is on the phone, then loads it by itself", async () => {
    mockUri = "";
    const { result } = await renderHook(() => useEngineOrnaments(true));
    expect(mockLoaded).toEqual([]);

    await lands("file:///v2/ornaments.qvo");
    expect(mockLoaded).toEqual(["file:///v2/ornaments.qvo"]);
    const set = ornamentSet(1);
    await act(async () => mockLoads.shift()!(set));
    expect(result.current).toBe(set);
  });

  it("frees the old set when a newer file lands", async () => {
    const { result } = await renderHook(() => useEngineOrnaments(true));
    const first = ornamentSet(1);
    await act(async () => mockLoads.shift()!(first));
    await lands("file:///v2/ornaments.qvo");
    expect(first.free).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
  });

  it("hands out no freed set while the data is removed and installed again", async () => {
    const { result, rerender } = await renderHook(
      ({ installed }: { installed: boolean }) => useEngineOrnaments(installed),
      { initialProps: { installed: true } }
    );
    const first = ornamentSet(1);
    mockLoads.shift()!(first);
    await waitFor(() => expect(result.current).toBe(first));

    await rerender({ installed: false });
    expect(first.free).toHaveBeenCalled();
    expect(result.current).toBeNull();

    await rerender({ installed: true });
    expect(result.current).toBeNull();
    const second = ornamentSet(2);
    mockLoads.shift()!(second);
    await waitFor(() => expect(result.current).toBe(second));
  });
});

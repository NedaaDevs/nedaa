import { renderHook, waitFor } from "@testing-library/react-native";

import { useEngineOrnaments } from "@/hooks/useEngineOrnaments";

type MockLoad = (set: { id: number; free: jest.Mock }) => void;
const mockLoads: MockLoad[] = [];
jest.mock("@quran.ws/qvp-react-native", () => ({
  QvpOrnaments: {
    load: () => new Promise((resolve) => mockLoads.push(resolve)),
  },
}));
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: { ornamentsUri: () => "file:///v1/ornaments.qvo" },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const ornamentSet = (id: number) => ({ id, free: jest.fn(async () => undefined) });

describe("useEngineOrnaments", () => {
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

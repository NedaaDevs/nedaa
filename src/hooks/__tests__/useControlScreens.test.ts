import { renderHook } from "@testing-library/react-native";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { useControlScreens } from "@/hooks/useControlScreens";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({ router: { navigate: (to: unknown) => mockNavigate(to) } }));

// Native's read-and-clear: a held route is returned once.
let mockHeld: string | null = null;
const mockListeners = new Set<() => void>();
jest.mock("expo-widget", () => ({
  takePendingScreen: () => {
    const held = mockHeld;
    mockHeld = null;
    return held;
  },
  addPendingScreenListener: (listener: () => void) => {
    mockListeners.add(listener);
    return { remove: () => mockListeners.delete(listener) };
  },
}));

const hold = (route: string) => {
  mockHeld = route;
  mockListeners.forEach((listener) => listener());
};

beforeEach(() => {
  mockNavigate.mockClear();
  mockHeld = null;
  mockListeners.clear();
});

describe("useControlScreens", () => {
  it("opens a route held before mount once, cold start", async () => {
    mockHeld = "compass";
    const { rerender } = await renderHook(() => useControlScreens(true));
    await rerender({});
    hold("");
    mockHeld = null;
    expect(mockNavigate.mock.calls).toEqual([
      [BACK_DESTINATION.COMPASS.href],
      [BACK_DESTINATION.HOME.href],
    ]);
  });

  it("opens a route held while running once, warm", async () => {
    await renderHook(() => useControlScreens(true));
    hold("athkar");
    mockListeners.forEach((listener) => listener());
    expect(mockNavigate.mock.calls).toEqual([[BACK_DESTINATION.ATHKAR.href]]);
  });

  it("takes and drops a route no Control sends", async () => {
    mockHeld = "settings";
    await renderHook(() => useControlScreens(true));
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockHeld).toBeNull();
  });

  it("leaves the route held until it may navigate", async () => {
    mockHeld = "compass";
    const { rerender } = await renderHook(({ can }: { can: boolean }) => useControlScreens(can), {
      initialProps: { can: false },
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    await rerender({ can: true });
    expect(mockNavigate.mock.calls).toEqual([[BACK_DESTINATION.COMPASS.href]]);
  });

  it("stops listening on unmount", async () => {
    const { unmount } = await renderHook(() => useControlScreens(true));
    await unmount();
    expect(mockListeners.size).toBe(0);
  });
});

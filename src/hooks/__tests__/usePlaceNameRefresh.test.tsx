import { act, renderHook } from "@testing-library/react-native";
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from "expo-network";

import { usePlaceNameRefresh } from "@/hooks/usePlaceNameRefresh";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { syncWidgetPayloads } from "@/services/widgetPayloads";
import { onForeground } from "@/utils/appForeground";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

jest.mock("@/utils/appForeground", () => ({ onForeground: jest.fn() }));
const mockOnForeground = jest.mocked(onForeground);
jest.mock("expo-network", () => ({
  addNetworkStateListener: jest.fn(),
  getNetworkStateAsync: jest.fn(),
}));
const mockNetworkListener = jest.mocked(addNetworkStateListener);
const mockNetworkState = jest.mocked(getNetworkStateAsync);
jest.mock("@/services/widgetPayloads", () => ({ syncWidgetPayloads: jest.fn() }));
const mockSyncWidgets = jest.mocked(syncWidgetPayloads);

const OFFLINE: NetworkState = { isConnected: false, isInternetReachable: false };
const ONLINE: NetworkState = { isConnected: true, isInternetReachable: true };

const refreshPlaceName = jest.fn(async () => false);
const removeForeground = jest.fn();
let returnToApp: () => void = () => {};
let networkChanges: (state: NetworkState) => void = () => {};
const removeNetwork = jest.fn();

describe("usePlaceNameRefresh", () => {
  beforeEach(() => {
    refreshPlaceName.mockClear();
    removeForeground.mockClear();
    mockOnForeground.mockImplementation((listener) => {
      returnToApp = listener;
      return { remove: removeForeground };
    });
    mockNetworkListener.mockImplementation((listener) => {
      networkChanges = listener;
      return { remove: removeNetwork };
    });
    mockNetworkState.mockResolvedValue(ONLINE);
    mockSyncWidgets.mockClear();
    useLocationStore.setState({ refreshPlaceName });
  });

  it("waits for the saved language before it looks", async () => {
    useAppStore.setState({ hasHydrated: false });
    const view = await renderHook(() => usePlaceNameRefresh());
    expect(refreshPlaceName).not.toHaveBeenCalled();

    await act(() => useAppStore.setState({ hasHydrated: true }));

    expect(refreshPlaceName).toHaveBeenCalledTimes(1);
    await view.unmount();
  });

  it("looks again on each return to the app, and stops when unmounted", async () => {
    useAppStore.setState({ hasHydrated: true });
    const view = await renderHook(() => usePlaceNameRefresh());

    returnToApp();
    expect(refreshPlaceName).toHaveBeenCalledTimes(2);

    await view.unmount();
    expect(removeForeground).toHaveBeenCalled();
    expect(removeNetwork).toHaveBeenCalled();
  });

  // A lookup that failed offline waits for the connection, not for each return.
  it("retries once the connection comes back", async () => {
    useAppStore.setState({ hasHydrated: true });
    const view = await renderHook(() => usePlaceNameRefresh());
    refreshPlaceName.mockClear();

    networkChanges(ONLINE);
    expect(refreshPlaceName).not.toHaveBeenCalled();
    networkChanges(OFFLINE);
    networkChanges(ONLINE);

    expect(refreshPlaceName).toHaveBeenCalledTimes(1);
    expect(refreshPlaceName).toHaveBeenCalledWith({ retry: true });
    await view.unmount();
  });

  // No event comes at a launch with no network; the first one is the return.
  it("retries when a launch offline comes online", async () => {
    mockNetworkState.mockResolvedValue(OFFLINE);
    useAppStore.setState({ hasHydrated: true });
    const view = await renderHook(() => usePlaceNameRefresh());
    await act(async () => {});
    refreshPlaceName.mockClear();

    networkChanges(ONLINE);

    expect(refreshPlaceName).toHaveBeenCalledTimes(1);
    expect(refreshPlaceName).toHaveBeenCalledWith({ retry: true });
    await view.unmount();
  });

  // The widgets name the place too, and set their names only when synced.
  it("redraws the widgets when a new name is written", async () => {
    useAppStore.setState({ hasHydrated: true });
    const view = await renderHook(() => usePlaceNameRefresh());

    useLocationStore.setState({ isGettingLocation: true });
    expect(mockSyncWidgets).not.toHaveBeenCalled();
    useLocationStore.setState({ localizedLocation: { city: "جدة", country: "السعودية" } });

    expect(mockSyncWidgets).toHaveBeenCalledTimes(1);
    await view.unmount();
  });
});

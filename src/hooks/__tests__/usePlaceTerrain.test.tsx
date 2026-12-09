import { act, renderHook } from "@testing-library/react-native";

import { TERRAIN, TERRAIN_QUERY } from "@/constants/Terrain";
import { LocationMode } from "@/enums/location";
import { usePlaceTerrain } from "@/hooks/usePlaceTerrain";
import { CitiesDB } from "@/services/cities-db";
import { useCitiesPackStore } from "@/stores/citiesPack";
import { useLocationStore } from "@/stores/location";
import type { ManualLocation, PlaceRecord } from "@/types/location";

jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    flushAll: jest.fn(),
    create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }),
    registerReportSection: jest.fn(),
  },
}));

jest.mock("@/services/cities-db", () => ({
  CitiesDB: { getPlaceTerrain: jest.fn() },
  isFullPackInstalled: jest.fn(() => false),
  invalidateCitiesDb: jest.fn(),
}));

const getPlaceTerrain = CitiesDB.getPlaceTerrain as jest.Mock;

const RIYADH_POINT = { latitude: 24.69, longitude: 46.72 };
const JEDDAH = { cityId: 105343, latitude: 21.49, longitude: 39.19 } as ManualLocation;

const setPlace = (partial: Partial<ReturnType<typeof useLocationStore.getState>>) =>
  useLocationStore.setState({ previousPlace: null, ...partial });

const deviceAt = (coords: typeof RIYADH_POINT) =>
  setPlace({
    locationMode: LocationMode.DEVICE,
    manualLocation: null,
    lastKnownCoords: coords,
    locationDetails: {
      ...useLocationStore.getState().locationDetails,
      coords: {
        ...coords,
        altitude: null,
        accuracy: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
    },
  });

const settle = async (options?: { newest: boolean }) => {
  const hook = await renderHook(() => usePlaceTerrain(options));
  await act(async () => {});
  return hook;
};

describe("usePlaceTerrain", () => {
  beforeEach(() => {
    getPlaceTerrain.mockReset();
    getPlaceTerrain.mockResolvedValue(TERRAIN.DESERT);
    useCitiesPackStore.setState({ isInstalled: false, isOutdated: false });
  });

  it("looks a chosen city up by its id", async () => {
    setPlace({
      locationMode: LocationMode.MANUAL,
      manualLocation: JEDDAH,
      lastKnownCoords: JEDDAH,
    });
    getPlaceTerrain.mockResolvedValue(TERRAIN.COAST);
    const { result } = await settle();
    expect(getPlaceTerrain).toHaveBeenCalledWith({ kind: TERRAIN_QUERY.CITY, gid: 105343 });
    expect(result.current).toBe(TERRAIN.COAST);
  });

  it("looks typed coordinates up by their point", async () => {
    const typed = { ...JEDDAH, cityId: null };
    setPlace({ locationMode: LocationMode.MANUAL, manualLocation: typed, lastKnownCoords: typed });
    await settle();
    expect(getPlaceTerrain).toHaveBeenCalledWith({
      kind: TERRAIN_QUERY.POINT,
      latitude: JEDDAH.latitude,
      longitude: JEDDAH.longitude,
    });
  });

  it("looks the device's place up by its point", async () => {
    deviceAt(RIYADH_POINT);
    const { result } = await settle();
    expect(getPlaceTerrain).toHaveBeenCalledWith({ kind: TERRAIN_QUERY.POINT, ...RIYADH_POINT });
    expect(result.current).toBe(TERRAIN.DESERT);
  });

  it("follows the place the times belong to while a new one lands", async () => {
    deviceAt(RIYADH_POINT);
    useLocationStore.setState({
      previousPlace: {
        locationMode: LocationMode.MANUAL,
        manualLocation: JEDDAH,
        coords: JEDDAH,
      } as unknown as PlaceRecord,
    });
    await settle();
    expect(getPlaceTerrain).toHaveBeenCalledWith({ kind: TERRAIN_QUERY.CITY, gid: 105343 });
  });

  it("follows the place just set when asked for the newest", async () => {
    deviceAt(RIYADH_POINT);
    useLocationStore.setState({
      previousPlace: {
        locationMode: LocationMode.MANUAL,
        manualLocation: JEDDAH,
        coords: JEDDAH,
      } as unknown as PlaceRecord,
    });
    await settle({ newest: true });
    expect(getPlaceTerrain).toHaveBeenCalledWith({ kind: TERRAIN_QUERY.POINT, ...RIYADH_POINT });
  });

  it("asks nothing new for a move of a few metres", async () => {
    deviceAt(RIYADH_POINT);
    await settle();
    await act(async () => deviceAt({ latitude: 24.6901, longitude: 46.7203 }));
    expect(getPlaceTerrain).toHaveBeenCalledTimes(1);
  });

  it("keeps the last terrain while the next is asked", async () => {
    deviceAt(RIYADH_POINT);
    const { result } = await settle();
    getPlaceTerrain.mockReturnValue(new Promise(() => {}));
    await act(async () => deviceAt({ latitude: 21.49, longitude: 39.19 }));
    expect(result.current).toBe(TERRAIN.DESERT);
  });

  it("looks again once an older pack is updated", async () => {
    deviceAt(RIYADH_POINT);
    useCitiesPackStore.setState({ isInstalled: true, isOutdated: true });
    await settle();
    await act(async () => useCitiesPackStore.setState({ isOutdated: false }));
    expect(getPlaceTerrain).toHaveBeenCalledTimes(2);
  });

  it("knows no terrain before any place", async () => {
    setPlace({ locationMode: LocationMode.DEVICE, manualLocation: null, lastKnownCoords: null });
    const { result } = await settle();
    expect(getPlaceTerrain).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it("knows none when the lookup fails", async () => {
    deviceAt(RIYADH_POINT);
    getPlaceTerrain.mockRejectedValue(new Error("no database"));
    const { result } = await settle();
    expect(result.current).toBeNull();
  });

  it("looks again once a pack is installed", async () => {
    deviceAt(RIYADH_POINT);
    await settle();
    await act(async () => useCitiesPackStore.setState({ isInstalled: true }));
    expect(getPlaceTerrain).toHaveBeenCalledTimes(2);
  });
});

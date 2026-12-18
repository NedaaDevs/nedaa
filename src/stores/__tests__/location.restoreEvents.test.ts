import { LOG_EVENT } from "@/constants/LogEvents";
import { PLACE_LOST, RESTORED_RECORD } from "@/constants/logEvents/placeAndTimes";
import { LocationMode } from "@/enums/location";
import { useLocationStore } from "@/stores/location";
import { initialLocationDetails } from "@/types/location";
import { AppLogger } from "@/utils/appLogger";
import { RIYADH_CITY } from "@/test-helpers/place";

jest.mock("@/adapters/location", () => ({ reverseGeocodeAsync: jest.fn() }));

jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log, event: jest.fn() } };
});

const mockEvent = AppLogger.event as jest.Mock;
const RIYADH_COORDS = { latitude: 24.7136, longitude: 46.6753 };

/** The store's own merge, as a launch runs it on the saved record. */
const restore = (persisted: unknown) => {
  const { merge } = useLocationStore.persist.getOptions();
  if (!merge) throw new Error("the location store has no merge");
  return merge(persisted, useLocationStore.getState());
};

beforeEach(() => mockEvent.mockClear());

it("logs a first launch as no record, with no place lost", () => {
  restore(undefined);

  expect(mockEvent.mock.calls).toEqual([
    [
      LOG_EVENT.LOCATION_RESTORED,
      { record: RESTORED_RECORD.NONE, mode: LocationMode.DEVICE, verified: false },
    ],
  ]);
});

it("logs a saved verified place, with no place lost", () => {
  restore({
    locationDetails: { ...initialLocationDetails, coords: RIYADH_COORDS },
    lastKnownCoords: RIYADH_COORDS,
    locationMode: LocationMode.DEVICE,
  });

  expect(mockEvent.mock.calls).toEqual([
    [
      LOG_EVENT.LOCATION_RESTORED,
      { record: RESTORED_RECORD.FOUND, mode: LocationMode.DEVICE, verified: true },
    ],
  ]);
});

it("logs a record with no place details as a lost place", () => {
  const restored = restore({ lastKnownCoords: RIYADH_COORDS, locationMode: LocationMode.DEVICE });

  expect(restored.locationDetails.coords).toEqual(initialLocationDetails.coords);
  expect(mockEvent).toHaveBeenCalledWith(LOG_EVENT.LOCATION_PLACE_LOST, {
    reason: PLACE_LOST.NO_DETAILS,
  });
});

it("logs a chosen-city record with no city as a lost place", () => {
  restore({
    locationDetails: { ...initialLocationDetails, coords: RIYADH_COORDS },
    locationMode: LocationMode.MANUAL,
    manualLocation: null,
  });

  expect(mockEvent).toHaveBeenCalledWith(LOG_EVENT.LOCATION_PLACE_LOST, {
    reason: PLACE_LOST.NO_CHOSEN_CITY,
  });
});

it("logs a chosen city with its mode, and no place lost", () => {
  restore({
    locationDetails: { ...initialLocationDetails, coords: RIYADH_COORDS },
    lastKnownCoords: RIYADH_COORDS,
    locationMode: LocationMode.MANUAL,
    manualLocation: RIYADH_CITY,
  });

  expect(mockEvent.mock.calls).toEqual([
    [
      LOG_EVENT.LOCATION_RESTORED,
      { record: RESTORED_RECORD.FOUND, mode: LocationMode.MANUAL, verified: true },
    ],
  ]);
});

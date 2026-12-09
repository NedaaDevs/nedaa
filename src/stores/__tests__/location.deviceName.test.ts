import { reverseGeocodeAsync } from "@/adapters/location";
import { FIX_SOURCE } from "@/constants/Location";
import { AppLocale } from "@/enums/app";
import { LocationMode, NameSource } from "@/enums/location";
import { useAppStore } from "@/stores/app";
import { useLocationStore, type LocationStore } from "@/stores/location";
import { JEDDAH_ROW } from "@/test-helpers/cityRows";
import { DUBAI_CITY } from "@/test-helpers/place";
import type { CitySearchResult } from "@/types/cities";
import { initialLocationDetails, type LocationObject } from "@/types/location";
import { AppLogger } from "@/utils/appLogger";
import { readLocation } from "@/utils/location";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("@/adapters/location", () => ({ reverseGeocodeAsync: jest.fn() }));
jest.mock("@/utils/location", () => ({
  ...jest.requireActual("@/utils/location"),
  readLocation: jest.fn(),
}));
jest.mock("@/services/cities-db", () => ({
  CitiesDB: {
    findNearestCity: jest.fn(),
    citiesWithin: jest.fn(),
    isFullPackInstalled: jest.fn(() => true),
  },
}));
let mockPhoneZone: string | null = "Asia/Riyadh";
jest.mock("@/utils/phoneZone", () => ({ readPhoneZone: () => mockPhoneZone }));
jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log, registerReportSection: jest.fn() } };
});

const { CitiesDB } = jest.requireMock("@/services/cities-db");
const log = AppLogger.create("location");
const mockReadLocation = readLocation as jest.Mock;
const mockDeviceGeocoder = reverseGeocodeAsync as jest.Mock;
const serverGeocoder = jest.fn<
  ReturnType<LocationStore["reverseGeocode"]>,
  Parameters<LocationStore["reverseGeocode"]>
>(async () => ({ city: "Al Balad", countryName: "Saudi Arabia", timezone: "Asia/Riyadh" }));

const ROW: CitySearchResult = {
  ...JEDDAH_ROW,
  names: { ar: "جدة", ur: null, ms: null },
  country: { name: "Saudi Arabia", names: { ar: "السعودية", ur: null, ms: null } },
  timezone: "Asia/Riyadh",
};

const FIX: LocationObject = {
  coords: {
    latitude: 21.5433,
    longitude: 39.1728,
    altitude: null,
    accuracy: 30,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: 1_750_000_000_000,
};

const state = () => useLocationStore.getState();

/** The database names the fix: Jeddah within 3 km, alone in its zone. */
const rowAnswers = () => {
  CitiesDB.findNearestCity.mockResolvedValue({ city: ROW, distanceKm: 3 });
  CitiesDB.citiesWithin.mockResolvedValue([{ city: ROW, distanceKm: 3 }]);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPhoneZone = "Asia/Riyadh";
  rowAnswers();
  mockReadLocation.mockResolvedValue({ location: FIX, source: FIX_SOURCE.FRESH });
  mockDeviceGeocoder.mockResolvedValue([
    { city: "Jeddah Governorate", country: "Saudi Arabia", isoCountryCode: "SA", timezone: null },
  ]);
  useAppStore.setState({ locale: AppLocale.AR, isFirstRun: false });
  useLocationStore.setState({
    locationMode: LocationMode.DEVICE,
    manualLocation: null,
    manualLocationChosenAt: null,
    locationDetails: initialLocationDetails,
    localizedLocation: { city: "", country: "" },
    lastKnownCoords: null,
    previousPlace: null,
    reverseGeocode: serverGeocoder,
  });
});

const expectRowPlace = () => {
  expect(state().locationDetails).toMatchObject({
    coords: FIX.coords,
    address: { city: ROW.name, country: ROW.country.name },
    timezone: ROW.timezone,
    countryCode: ROW.countryCode,
    error: null,
  });
  expect(state().localizedLocation).toEqual({ city: "جدة", country: "السعودية" });
  expect(state().lastKnownCoords).toEqual({
    latitude: FIX.coords.latitude,
    longitude: FIX.coords.longitude,
  });
};

describe("a fix the database names", () => {
  it("first fix: names the place from the row and asks no geocoder", async () => {
    await state().initializeLocation();

    expectRowPlace();
    expect(mockDeviceGeocoder).toHaveBeenCalledTimes(0);
    expect(serverGeocoder).toHaveBeenCalledTimes(0);
    expect(log.i).toHaveBeenCalledWith("Name", NameSource.CITY_ROW);
  });

  it("refresh: names the place from the row and asks no geocoder", async () => {
    await state().updateCurrentLocation();

    expectRowPlace();
    expect(mockDeviceGeocoder).toHaveBeenCalledTimes(0);
    expect(serverGeocoder).toHaveBeenCalledTimes(0);
  });

  it("adopting the device over a chosen city keeps the row's names", async () => {
    state().setManualLocation(DUBAI_CITY);

    await state().adoptDeviceLocation();

    expect(state().locationMode).toBe(LocationMode.DEVICE);
    expectRowPlace();
    expect(mockDeviceGeocoder).toHaveBeenCalledTimes(0);
    expect(serverGeocoder).toHaveBeenCalledTimes(0);
  });

  it("renames a stored server name from the row at the next fix", async () => {
    useLocationStore.setState({ localizedLocation: { city: "البلد", country: "السعودية" } });

    await state().updateCurrentLocation();

    expect(state().localizedLocation.city).toBe("جدة");
  });

  it("the offer card and the hero name the same row for the same fix", async () => {
    await state().applyCityCandidate({
      point: FIX.coords,
      accuracyKm: null,
      fixedAt: Date.now(),
      zone: ROW.timezone,
      countryCode: ROW.countryCode,
      name: null,
      distanceKm: 0,
    });
    const offered = state().localizedLocation;
    useLocationStore.setState({ localizedLocation: { city: "", country: "" } });

    await state().updateCurrentLocation();

    expect(offered.city).toBe("جدة");
    expect(state().localizedLocation).toEqual(offered);
  });

  it("a place written during the naming keeps the first fix off it", async () => {
    CitiesDB.citiesWithin.mockImplementation(async () => {
      useLocationStore.setState((now) => ({ placeRevision: now.placeRevision + 1 }));
      return [{ city: ROW, distanceKm: 3 }];
    });

    await state().initializeLocation();

    expect(state().localizedLocation).toEqual({ city: "", country: "" });
    expect(state().locationDetails.address).not.toEqual({
      city: ROW.name,
      country: ROW.country.name,
    });
  });

  it("a place written during the naming keeps the refresh off it", async () => {
    CitiesDB.citiesWithin.mockImplementation(async () => {
      useLocationStore.setState((now) => ({ placeRevision: now.placeRevision + 1 }));
      return [{ city: ROW, distanceKm: 3 }];
    });

    await state().updateCurrentLocation();

    expect(state().locationDetails).toEqual(initialLocationDetails);
    expect(state().localizedLocation).toEqual({ city: "", country: "" });
  });

  it("a city chosen during the naming keeps the first fix off the place", async () => {
    CitiesDB.citiesWithin.mockImplementation(async () => {
      state().setManualLocation(DUBAI_CITY);
      return [{ city: ROW, distanceKm: 3 }];
    });

    await state().initializeLocation();

    expect(state().locationMode).toBe(LocationMode.MANUAL);
    expect(state().locationDetails.timezone).toBe(DUBAI_CITY.timezone);
  });

  it("a city chosen during the naming keeps the refresh off the place", async () => {
    CitiesDB.citiesWithin.mockImplementation(async () => {
      state().setManualLocation(DUBAI_CITY);
      return [{ city: ROW, distanceKm: 3 }];
    });

    await state().updateCurrentLocation();

    expect(state().locationMode).toBe(LocationMode.MANUAL);
    expect(state().localizedLocation.city).toBe(DUBAI_CITY.name);
  });
});

describe("a fix the database leaves to the server", () => {
  it("asks both geocoders when the phone's zone disagrees", async () => {
    mockPhoneZone = "Europe/London";

    await state().initializeLocation();

    expect(mockDeviceGeocoder).toHaveBeenCalledTimes(1);
    expect(serverGeocoder).toHaveBeenCalledTimes(1);
    expect(state().localizedLocation.city).toBe("Al Balad");
    expect(log.i).toHaveBeenCalledWith("Name", NameSource.SERVER);
  });

  it("adopting the device drops the chosen city's translated name", async () => {
    // The device's city has the chosen city's English name, so the read keeps
    // the Arabic name; adoption shows the device's own until translation lands.
    CitiesDB.findNearestCity.mockResolvedValue(null);
    mockDeviceGeocoder.mockResolvedValue([
      { city: DUBAI_CITY.name, country: DUBAI_CITY.country.name, isoCountryCode: "AE" },
    ]);
    serverGeocoder.mockReturnValueOnce(new Promise(() => {}));
    state().setManualLocation(DUBAI_CITY);
    useLocationStore.setState({ localizedLocation: { city: "دبي", country: "الإمارات" } });

    await state().adoptDeviceLocation();

    expect(state().locationMode).toBe(LocationMode.DEVICE);
    expect(state().localizedLocation).toEqual({
      city: DUBAI_CITY.name,
      country: DUBAI_CITY.country.name,
    });
  });

  it("asks the device geocoder on a refresh with no row near", async () => {
    CitiesDB.findNearestCity.mockResolvedValue(null);

    await state().updateCurrentLocation();

    expect(mockDeviceGeocoder).toHaveBeenCalledTimes(1);
    expect(state().locationDetails.address?.city).toBe("Jeddah Governorate");
    expect(log.i).toHaveBeenCalledWith("Name", NameSource.DEVICE);
  });
});

describe("the times' zone", () => {
  it("replaces the named zone, and the difference is logged", () => {
    useLocationStore.setState({
      locationDetails: { ...initialLocationDetails, timezone: "Asia/Riyadh" },
    });

    state().setTimezone("Asia/Aden");

    expect(state().locationDetails.timezone).toBe("Asia/Aden");
    expect(log.i).toHaveBeenCalledWith("Zone", expect.any(String));
  });

  it("logs nothing when the zones agree", () => {
    useLocationStore.setState({
      locationDetails: { ...initialLocationDetails, timezone: "Asia/Riyadh" },
    });

    state().setTimezone("Asia/Riyadh");

    expect(log.i).not.toHaveBeenCalledWith("Zone", expect.any(String));
  });
});

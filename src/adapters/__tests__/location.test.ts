const mockPermission = {
  status: "granted",
  granted: true,
  canAskAgain: true,
  expires: "never",
  android: { accuracy: "fine" },
} as const;

const mockLocation = {
  coords: {
    latitude: 24.7136,
    longitude: 46.6753,
    altitude: 612,
    accuracy: 12,
    altitudeAccuracy: 5,
    heading: 0,
    speed: 0,
  },
  timestamp: 1_750_000_000_000,
  mocked: false,
};

describe("location adapter", () => {
  beforeEach(() => {
    jest.dontMock("expo-foss-platform");
    jest.dontMock("expo-hms-location");
    jest.dontMock("expo-location");
    jest.resetModules();
  });

  afterEach(() => {
    jest.dontMock("expo-foss-platform");
    jest.dontMock("expo-hms-location");
    jest.dontMock("expo-location");
    jest.resetModules();
  });

  it("uses Huawei Location Kit when the HMS native module is available", async () => {
    const hmsGetCurrentPositionAsync = jest.fn().mockResolvedValue(mockLocation);

    jest.doMock("expo-hms-location", () => ({
      ExpoHmsLocationModule: {
        isAvailable: true,
        getCurrentPositionAsync: hmsGetCurrentPositionAsync,
      },
    }));
    jest.doMock("expo-location", () => {
      throw new Error("GMS location must not load in an HMS build");
    });

    let isolatedLocation: typeof import("@/adapters/location") | undefined;
    jest.isolateModules(() => {
      isolatedLocation =
        jest.requireActual<typeof import("@/adapters/location")>("@/adapters/location");
    });
    const Location = isolatedLocation!;

    await expect(
      Location.getCurrentPositionAsync({ accuracy: Location.LocationAccuracy.LOW })
    ).resolves.toEqual(mockLocation);
    expect(hmsGetCurrentPositionAsync).toHaveBeenCalledWith({
      accuracy: Location.LocationAccuracy.LOW,
    });
  });

  it.each([true, false])("says whether Huawei Location Kit reads the position (%s)", (hms) => {
    jest.doMock("expo-hms-location", () => ({ ExpoHmsLocationModule: { isAvailable: hms } }));

    let isolatedLocation: typeof import("@/adapters/location") | undefined;
    jest.isolateModules(() => {
      isolatedLocation =
        jest.requireActual<typeof import("@/adapters/location")>("@/adapters/location");
    });

    expect(isolatedLocation!.usesHmsLocation()).toBe(hms);
  });

  it("uses LocationManager when the platform native module is available", async () => {
    const platformGetCurrentPositionAsync = jest.fn().mockResolvedValue(mockLocation);

    jest.doMock("expo-hms-location", () => ({ ExpoHmsLocationModule: { isAvailable: false } }));
    jest.doMock("expo-foss-platform", () => ({
      ExpoPlatformLocationModule: {
        isAvailable: true,
        getCurrentPositionAsync: platformGetCurrentPositionAsync,
      },
    }));
    jest.doMock("expo-location", () => {
      throw new Error("GMS location must not load in a foss build");
    });

    let isolatedLocation: typeof import("@/adapters/location") | undefined;
    jest.isolateModules(() => {
      isolatedLocation =
        jest.requireActual<typeof import("@/adapters/location")>("@/adapters/location");
    });
    const Location = isolatedLocation!;

    await expect(
      Location.getCurrentPositionAsync({ accuracy: Location.LocationAccuracy.LOW })
    ).resolves.toEqual(mockLocation);
    expect(Location.usesPlatformLocation()).toBe(true);
    expect(Location.usesHmsLocation()).toBe(false);
  });

  it("uses Expo Location when the HMS native module is absent", async () => {
    const expoGetForegroundPermissionsAsync = jest.fn().mockResolvedValue(mockPermission);

    jest.doMock("expo-hms-location", () => ({
      ExpoHmsLocationModule: { isAvailable: false },
    }));
    jest.doMock("expo-location", () => ({
      getForegroundPermissionsAsync: expoGetForegroundPermissionsAsync,
    }));

    let isolatedLocation: typeof import("@/adapters/location") | undefined;
    jest.isolateModules(() => {
      isolatedLocation =
        jest.requireActual<typeof import("@/adapters/location")>("@/adapters/location");
    });
    const Location = isolatedLocation!;

    await expect(Location.getForegroundPermissionsAsync()).resolves.toEqual(mockPermission);
    expect(expoGetForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  describe("getLastKnownPositionAsync", () => {
    const MAX_AGE_MS = 60_000;
    const NOW = 1_750_000_000_000;

    const loadAdapter = () => {
      let isolated: typeof import("@/adapters/location") | undefined;
      jest.isolateModules(() => {
        isolated = jest.requireActual<typeof import("@/adapters/location")>("@/adapters/location");
      });
      return isolated!;
    };

    const mockHms = (lastKnown: unknown) => {
      jest.doMock("expo-hms-location", () => ({
        ExpoHmsLocationModule: {
          isAvailable: true,
          getLastKnownPositionAsync: jest.fn().mockResolvedValue(lastKnown),
        },
      }));
      jest.doMock("expo-location", () => {
        throw new Error("GMS location must not load in an HMS build");
      });
    };

    beforeEach(() => {
      jest.spyOn(Date, "now").mockReturnValue(NOW);
    });
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("asks Expo Location for a fix no older than the max age", async () => {
      const expoGetLastKnown = jest.fn().mockResolvedValue(mockLocation);
      jest.doMock("expo-hms-location", () => ({ ExpoHmsLocationModule: { isAvailable: false } }));
      jest.doMock("expo-location", () => ({ getLastKnownPositionAsync: expoGetLastKnown }));

      await expect(loadAdapter().getLastKnownPositionAsync(MAX_AGE_MS)).resolves.toEqual(
        mockLocation
      );
      expect(expoGetLastKnown).toHaveBeenCalledWith({ maxAge: MAX_AGE_MS });
    });

    it("keeps a Huawei fix within the max age", async () => {
      const recent = { ...mockLocation, timestamp: NOW - MAX_AGE_MS };
      mockHms(recent);

      await expect(loadAdapter().getLastKnownPositionAsync(MAX_AGE_MS)).resolves.toEqual(recent);
    });

    it("drops a Huawei fix older than the max age", async () => {
      mockHms({ ...mockLocation, timestamp: NOW - MAX_AGE_MS - 1 });

      await expect(loadAdapter().getLastKnownPositionAsync(MAX_AGE_MS)).resolves.toBeNull();
    });

    it.each([
      ["keeps", 0, true],
      ["drops", 1, false],
    ])("%s a LocationManager fix by its age", async (_verb, overBy, kept) => {
      const fix = { ...mockLocation, timestamp: NOW - MAX_AGE_MS - overBy };
      jest.doMock("expo-hms-location", () => ({ ExpoHmsLocationModule: { isAvailable: false } }));
      jest.doMock("expo-foss-platform", () => ({
        ExpoPlatformLocationModule: {
          isAvailable: true,
          getLastKnownPositionAsync: jest.fn().mockResolvedValue(fix),
        },
      }));
      jest.doMock("expo-location", () => {
        throw new Error("GMS location must not load in a foss build");
      });

      await expect(loadAdapter().getLastKnownPositionAsync(MAX_AGE_MS)).resolves.toEqual(
        kept ? fix : null
      );
    });

    it("passes on a missing Huawei fix as null", async () => {
      mockHms(null);

      await expect(loadAdapter().getLastKnownPositionAsync(MAX_AGE_MS)).resolves.toBeNull();
    });
  });

  // Android 13+ can drop a geocoder error unanswered, so the call has a limit.
  describe("reverseGeocodeAsync", () => {
    const POINT = { latitude: 24.7136, longitude: 46.6753 };
    const ADDRESS = { city: "Riyadh" };

    const loadWithGeocoder = (geocode: () => Promise<unknown>) => {
      jest.doMock("expo-hms-location", () => ({ ExpoHmsLocationModule: { isAvailable: false } }));
      jest.doMock("expo-location", () => ({ reverseGeocodeAsync: jest.fn(geocode) }));
      let isolated: typeof import("@/adapters/location") | undefined;
      jest.isolateModules(() => {
        isolated = jest.requireActual<typeof import("@/adapters/location")>("@/adapters/location");
      });
      return isolated!;
    };

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("passes on the geocoder's answer", async () => {
      const Location = loadWithGeocoder(() => Promise.resolve([ADDRESS]));

      await expect(Location.reverseGeocodeAsync(POINT)).resolves.toEqual([ADDRESS]);
    });

    it("rejects once the geocoder gives no answer within the limit", async () => {
      const Location = loadWithGeocoder(() => new Promise(() => {}));
      const geocode = Location.reverseGeocodeAsync(POINT);

      jest.advanceTimersByTime(Location.REVERSE_GEOCODE_TIMEOUT_MS);

      await expect(geocode).rejects.toThrow();
    });

    it("takes an answer that arrives just inside the limit", async () => {
      let answer: (addresses: unknown) => void = () => {};
      const Location = loadWithGeocoder(() => new Promise((resolve) => (answer = resolve)));
      const geocode = Location.reverseGeocodeAsync(POINT);

      jest.advanceTimersByTime(Location.REVERSE_GEOCODE_TIMEOUT_MS - 1);
      answer([ADDRESS]);

      await expect(geocode).resolves.toEqual([ADDRESS]);
    });
  });
});

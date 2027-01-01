import {
  PLATFORM_LOCATION_EVENT,
  type PlatformLocationEvents,
} from "../ExpoPlatformLocation.types";

type Listener = (event: unknown) => void;

type MockNativeModule = {
  addListener: jest.Mock;
  getCurrentPositionAsync: jest.Mock;
  getLastKnownPositionAsync: jest.Mock;
  getForegroundPermissionsAsync: jest.Mock;
  requestForegroundPermissionsAsync: jest.Mock;
  hasServicesEnabledAsync: jest.Mock;
  reverseGeocodeAsync: jest.Mock;
  startWatchingAsync: jest.Mock;
  stopWatchingAsync: jest.Mock;
};

const LOCATION_MODULE = "ExpoPlatformLocation";
const INSTALL_MODULE = "ExpoInstallSource";

const loadWith = (linked: Readonly<Record<string, object>>) => {
  jest.doMock("expo-modules-core", () => ({
    ...jest.requireActual("expo-modules-core"),
    requireOptionalNativeModule: (name: string) => linked[name] ?? null,
  }));
  let subject: typeof import("../index");
  jest.isolateModules(() => {
    subject = jest.requireActual<typeof import("../index")>("../index");
  });
  return subject!;
};

const loadSubject = () => {
  const listeners = new Map<string, Set<Listener>>();
  const nativeModule: MockNativeModule = {
    addListener: jest.fn((eventName: string, listener: Listener) => {
      const eventListeners = listeners.get(eventName) ?? new Set<Listener>();
      eventListeners.add(listener);
      listeners.set(eventName, eventListeners);
      return { remove: () => eventListeners.delete(listener) };
    }),
    getCurrentPositionAsync: jest.fn(),
    getLastKnownPositionAsync: jest.fn(),
    getForegroundPermissionsAsync: jest.fn(),
    requestForegroundPermissionsAsync: jest.fn(),
    hasServicesEnabledAsync: jest.fn(),
    reverseGeocodeAsync: jest.fn(),
    startWatchingAsync: jest.fn(),
    stopWatchingAsync: jest.fn(),
  };

  const subject = loadWith({ [LOCATION_MODULE]: nativeModule }).ExpoPlatformLocationModule;

  return {
    ExpoPlatformLocationModule: subject,
    nativeModule,
    emit: (eventName: keyof PlatformLocationEvents, event: unknown) => {
      listeners.get(eventName)?.forEach((listener) => listener(event));
    },
    listenerCount: (eventName: keyof PlatformLocationEvents) => listeners.get(eventName)?.size ?? 0,
  };
};

afterEach(() => {
  jest.dontMock("expo-modules-core");
  jest.resetModules();
});

describe("a build that links neither module", () => {
  it("reports location as unavailable and refuses a read", () => {
    const { ExpoPlatformLocationModule } = loadWith({});
    expect(ExpoPlatformLocationModule.isAvailable).toBe(false);
    expect(() => ExpoPlatformLocationModule.getCurrentPositionAsync({})).toThrow();
  });

  it("names no installer", () => {
    expect(loadWith({}).ExpoInstallSourceModule.installerPackageName()).toBeNull();
  });
});

describe("ExpoInstallSourceModule", () => {
  it.each(["org.fdroid.fdroid", null])("passes on the installer %s", (installer) => {
    const native = { installerPackageName: jest.fn(() => installer) };
    const { ExpoInstallSourceModule } = loadWith({ [INSTALL_MODULE]: native });
    expect(ExpoInstallSourceModule.installerPackageName()).toBe(installer);
  });
});

describe("ExpoPlatformLocationModule", () => {
  it("reports the native module as available", () => {
    const { ExpoPlatformLocationModule } = loadSubject();

    expect(ExpoPlatformLocationModule.isAvailable).toBe(true);
  });

  it("delegates one-shot position requests to the native module", async () => {
    const { ExpoPlatformLocationModule, nativeModule } = loadSubject();
    const position = {
      coords: {
        latitude: 24.7136,
        longitude: 46.6753,
        altitude: null,
        accuracy: 15,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
      timestamp: 1_750_000_000_000,
      mocked: false,
    };
    nativeModule.getCurrentPositionAsync.mockResolvedValue(position);

    await expect(
      ExpoPlatformLocationModule.getCurrentPositionAsync({ accuracy: 2 })
    ).resolves.toEqual(position);
    expect(nativeModule.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 2 });
  });

  it("delegates last-known position requests to the native module", async () => {
    const { ExpoPlatformLocationModule, nativeModule } = loadSubject();
    const position = {
      coords: {
        latitude: 24.7136,
        longitude: 46.6753,
        altitude: null,
        accuracy: 15,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
      timestamp: 1_750_000_000_000,
      mocked: false,
    };
    nativeModule.getLastKnownPositionAsync.mockResolvedValue(position);

    await expect(ExpoPlatformLocationModule.getLastKnownPositionAsync()).resolves.toEqual(position);
  });

  it("passes on a missing last-known position as null", async () => {
    const { ExpoPlatformLocationModule, nativeModule } = loadSubject();
    nativeModule.getLastKnownPositionAsync.mockResolvedValue(null);

    await expect(ExpoPlatformLocationModule.getLastKnownPositionAsync()).resolves.toBeNull();
  });

  it("routes watch events by id and removes the native watch", async () => {
    const { ExpoPlatformLocationModule, emit, nativeModule } = loadSubject();
    nativeModule.startWatchingAsync.mockResolvedValue(undefined);
    nativeModule.stopWatchingAsync.mockResolvedValue(undefined);
    const first = jest.fn();
    const second = jest.fn();

    const firstSubscription = await ExpoPlatformLocationModule.watchPositionAsync(
      { accuracy: 4 },
      first
    );
    await ExpoPlatformLocationModule.watchPositionAsync({ accuracy: 4 }, second);

    const firstWatchId = nativeModule.startWatchingAsync.mock.calls[0][0];
    const secondWatchId = nativeModule.startWatchingAsync.mock.calls[1][0];
    const position = {
      coords: {
        latitude: 21.4225,
        longitude: 39.8262,
        altitude: null,
        accuracy: 10,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
      timestamp: 1_750_000_000_000,
    };

    emit(PLATFORM_LOCATION_EVENT.UPDATE, { watchId: secondWatchId, location: position });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(position);

    firstSubscription.remove();
    expect(nativeModule.stopWatchingAsync).toHaveBeenCalledWith(firstWatchId);
  });

  it("routes watch errors by id to the error callback", async () => {
    const { ExpoPlatformLocationModule, emit, nativeModule } = loadSubject();
    nativeModule.startWatchingAsync.mockResolvedValue(undefined);
    const firstError = jest.fn();
    const secondError = jest.fn();

    await ExpoPlatformLocationModule.watchPositionAsync({ accuracy: 4 }, jest.fn(), firstError);
    await ExpoPlatformLocationModule.watchPositionAsync({ accuracy: 4 }, jest.fn(), secondError);

    const secondWatchId = nativeModule.startWatchingAsync.mock.calls[1][0];
    emit(PLATFORM_LOCATION_EVENT.ERROR, { watchId: secondWatchId, reason: "timeout" });
    expect(firstError).not.toHaveBeenCalled();
    expect(secondError).toHaveBeenCalledWith("timeout");
  });

  it("detaches both native listeners on remove and stops the watch once", async () => {
    const { ExpoPlatformLocationModule, listenerCount, nativeModule } = loadSubject();
    nativeModule.startWatchingAsync.mockResolvedValue(undefined);
    nativeModule.stopWatchingAsync.mockResolvedValue(undefined);

    const subscription = await ExpoPlatformLocationModule.watchPositionAsync(
      { accuracy: 4 },
      jest.fn()
    );
    expect(listenerCount(PLATFORM_LOCATION_EVENT.UPDATE)).toBe(1);
    expect(listenerCount(PLATFORM_LOCATION_EVENT.ERROR)).toBe(1);

    subscription.remove();
    subscription.remove();
    expect(listenerCount(PLATFORM_LOCATION_EVENT.UPDATE)).toBe(0);
    expect(listenerCount(PLATFORM_LOCATION_EVENT.ERROR)).toBe(0);
    expect(nativeModule.stopWatchingAsync).toHaveBeenCalledTimes(1);
  });

  it("detaches both native listeners when the native watch fails to start", async () => {
    const { ExpoPlatformLocationModule, listenerCount, nativeModule } = loadSubject();
    const startFailure = new Error("start failed");
    nativeModule.startWatchingAsync.mockRejectedValue(startFailure);

    await expect(
      ExpoPlatformLocationModule.watchPositionAsync({ accuracy: 4 }, jest.fn())
    ).rejects.toBe(startFailure);
    expect(nativeModule.addListener).toHaveBeenCalledTimes(2);
    expect(listenerCount(PLATFORM_LOCATION_EVENT.UPDATE)).toBe(0);
    expect(listenerCount(PLATFORM_LOCATION_EVENT.ERROR)).toBe(0);
  });

  it("handles a native watch cleanup rejection", async () => {
    const { ExpoPlatformLocationModule, nativeModule } = loadSubject();
    const stopFailure = { catch: jest.fn() };
    nativeModule.startWatchingAsync.mockResolvedValue(undefined);
    nativeModule.stopWatchingAsync.mockReturnValue(stopFailure);

    const subscription = await ExpoPlatformLocationModule.watchPositionAsync(
      { accuracy: 4 },
      jest.fn()
    );
    subscription.remove();

    expect(stopFailure.catch).toHaveBeenCalledWith(expect.any(Function));
  });
});

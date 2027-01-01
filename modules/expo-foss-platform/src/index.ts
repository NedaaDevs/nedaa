import {
  requireOptionalNativeModule,
  type NativeModule as ExpoNativeModule,
} from "expo-modules-core";

import {
  PLATFORM_LOCATION_EVENT,
  type ExpoPlatformLocationNativeModule,
  type PlatformGeocodedAddress,
  type PlatformLocationCallback,
  type PlatformLocationErrorCallback,
  type PlatformLocationEvents,
  type PlatformLocationObject,
  type PlatformLocationOptions,
  type PlatformLocationPermissionResponse,
  type PlatformLocationSubscription,
  type PlatformReverseGeocodeInput,
} from "./ExpoPlatformLocation.types";

// The exported NativeModule type is the constructor and drops the events map.
type PlatformLocationNativeModule = ExpoPlatformLocationNativeModule &
  InstanceType<typeof ExpoNativeModule<PlatformLocationEvents>>;

export type {
  PlatformGeocodedAddress,
  PlatformLocationCoordinates,
  PlatformLocationEvents,
  PlatformLocationObject,
  PlatformLocationOptions,
  PlatformLocationPermissionResponse,
  PlatformLocationSubscription,
  PlatformReverseGeocodeInput,
} from "./ExpoPlatformLocation.types";
export { PLATFORM_LOCATION_EVENT } from "./ExpoPlatformLocation.types";

const NativeModule =
  requireOptionalNativeModule<PlatformLocationNativeModule>("ExpoPlatformLocation");

let nextWatchId = 0;

const requirePlatformLocation = (): PlatformLocationNativeModule => {
  if (!NativeModule) {
    throw new Error("Platform location is unavailable in this build");
  }
  return NativeModule;
};

export const ExpoPlatformLocationModule = {
  isAvailable: NativeModule !== null,

  getForegroundPermissionsAsync(): Promise<PlatformLocationPermissionResponse> {
    return requirePlatformLocation().getForegroundPermissionsAsync();
  },

  requestForegroundPermissionsAsync(): Promise<PlatformLocationPermissionResponse> {
    return requirePlatformLocation().requestForegroundPermissionsAsync();
  },

  hasServicesEnabledAsync(): Promise<boolean> {
    return requirePlatformLocation().hasServicesEnabledAsync();
  },

  getCurrentPositionAsync(options: PlatformLocationOptions = {}): Promise<PlatformLocationObject> {
    return requirePlatformLocation().getCurrentPositionAsync(options);
  },

  getLastKnownPositionAsync(): Promise<PlatformLocationObject | null> {
    return requirePlatformLocation().getLastKnownPositionAsync();
  },

  reverseGeocodeAsync(location: PlatformReverseGeocodeInput): Promise<PlatformGeocodedAddress[]> {
    return requirePlatformLocation().reverseGeocodeAsync(location);
  },

  async watchPositionAsync(
    options: PlatformLocationOptions,
    callback: PlatformLocationCallback,
    errorCallback?: PlatformLocationErrorCallback
  ): Promise<PlatformLocationSubscription> {
    const nativeModule = requirePlatformLocation();
    const watchId = ++nextWatchId;
    const locationSubscription = nativeModule.addListener(
      PLATFORM_LOCATION_EVENT.UPDATE,
      (event) => {
        if (event.watchId === watchId) callback(event.location);
      }
    );
    const errorSubscription = nativeModule.addListener(PLATFORM_LOCATION_EVENT.ERROR, (event) => {
      if (event.watchId === watchId) errorCallback?.(event.reason);
    });

    try {
      await nativeModule.startWatchingAsync(watchId, options);
    } catch (error) {
      locationSubscription.remove();
      errorSubscription.remove();
      throw error;
    }

    let removed = false;
    return {
      remove: () => {
        if (removed) return;
        removed = true;
        locationSubscription.remove();
        errorSubscription.remove();
        void nativeModule.stopWatchingAsync(watchId).catch((error) => {
          console.warn("[ExpoPlatformLocation] Failed to stop location watch", error);
        });
      },
    };
  },
};

const InstallSourceModule = requireOptionalNativeModule<{
  installerPackageName(): string | null;
}>("ExpoInstallSource");

export const ExpoInstallSourceModule = {
  /** The installing app's package name; null for a sideloaded APK. */
  installerPackageName(): string | null {
    return InstallSourceModule?.installerPackageName() ?? null;
  },
};

export type PlatformLocationOptions = {
  accuracy?: number;
  distanceInterval?: number;
  mayShowUserSettingsDialog?: boolean;
  timeInterval?: number;
};

export type PlatformLocationCoordinates = {
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  speed: number | null;
};

export type PlatformLocationObject = {
  coords: PlatformLocationCoordinates;
  timestamp: number;
  mocked?: boolean;
};

export type PlatformLocationPermissionResponse = {
  status: "granted" | "denied" | "undetermined";
  granted: boolean;
  canAskAgain: boolean;
  expires: "never";
  android: {
    accuracy: "fine" | "coarse" | "none";
  };
};

export type PlatformReverseGeocodeInput = {
  latitude: number;
  longitude: number;
};

export type PlatformGeocodedAddress = {
  city: string | null;
  district: string | null;
  streetNumber: string | null;
  street: string | null;
  region: string | null;
  subregion: string | null;
  country: string | null;
  postalCode: string | null;
  name: string | null;
  isoCountryCode: string | null;
  timezone: string | null;
  formattedAddress: string | null;
};

export type PlatformLocationSubscription = {
  remove: () => void;
};

export type PlatformLocationCallback = (location: PlatformLocationObject) => void;
export type PlatformLocationErrorCallback = (reason: string) => void;

export type PlatformLocationUpdateEvent = {
  watchId: number;
  location: PlatformLocationObject;
};

export type PlatformLocationErrorEvent = {
  watchId: number;
  reason: string;
};

export const PLATFORM_LOCATION_EVENT = {
  UPDATE: "onLocationUpdate",
  ERROR: "onLocationError",
} as const;

export type PlatformLocationEvents = {
  [PLATFORM_LOCATION_EVENT.UPDATE]: (event: PlatformLocationUpdateEvent) => void;
  [PLATFORM_LOCATION_EVENT.ERROR]: (event: PlatformLocationErrorEvent) => void;
};

export type ExpoPlatformLocationNativeModule = {
  getForegroundPermissionsAsync(): Promise<PlatformLocationPermissionResponse>;
  requestForegroundPermissionsAsync(): Promise<PlatformLocationPermissionResponse>;
  hasServicesEnabledAsync(): Promise<boolean>;
  getCurrentPositionAsync(options: PlatformLocationOptions): Promise<PlatformLocationObject>;
  /** The provider's cached fix of any age, or null when it holds none. */
  getLastKnownPositionAsync(): Promise<PlatformLocationObject | null>;
  reverseGeocodeAsync(location: PlatformReverseGeocodeInput): Promise<PlatformGeocodedAddress[]>;
  startWatchingAsync(watchId: number, options: PlatformLocationOptions): Promise<void>;
  stopWatchingAsync(watchId: number): Promise<void>;
};

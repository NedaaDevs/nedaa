import {
  getCurrentPositionAsync,
  getForegroundPermissionsAsync,
  getLastKnownPositionAsync,
  hasServicesEnabledAsync,
  requestForegroundPermissionsAsync,
  usesHmsLocation,
  usesPlatformLocation,
} from "@/adapters/location";
import { FIX_SOURCE, LOCATION_FAILURE } from "@/constants/Location";
import { LOG_EVENT } from "@/constants/LogEvents";
import {
  ACCURACY_CLASS,
  LOCATION_PROVIDER,
  PERMISSION_ANSWER,
  PERMISSION_PRECISION,
} from "@/constants/logEvents/placeAndTimes";
import { LocalPermissionStatus } from "@/enums/location";
import { AppLogger } from "@/utils/appLogger";
import {
  accuracyClassOf,
  permissionPrecisionOf,
  readLocation,
  requestLocationPermission,
} from "@/utils/location";

jest.mock("@/adapters/location", () => ({
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  usesHmsLocation: jest.fn(() => false),
  usesPlatformLocation: jest.fn(() => false),
  LocationAccuracy: { LOW: 2, HIGH: 4 },
}));

jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log, event: jest.fn() } };
});

const mockEvent = AppLogger.event as jest.Mock;
const mockRequest = requestForegroundPermissionsAsync as jest.Mock;
const mockCheck = getForegroundPermissionsAsync as jest.Mock;
const mockPosition = getCurrentPositionAsync as jest.Mock;
const mockLastKnown = getLastKnownPositionAsync as jest.Mock;
const mockServices = hasServicesEnabledAsync as jest.Mock;
const mockUsesHms = usesHmsLocation as jest.Mock;
const mockUsesPlatform = usesPlatformLocation as jest.Mock;

const fixWith = (accuracy: number | null) => ({
  coords: {
    latitude: 24.7136,
    longitude: 46.6753,
    altitude: null,
    accuracy,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: 1_750_000_000_000,
});

/** Every event written, as [event name, fields]. */
const written = () =>
  mockEvent.mock.calls.map(([event, fields]: [{ name: string }, object]) => [event.name, fields]);

beforeEach(() => {
  jest.clearAllMocks();
  mockUsesHms.mockReturnValue(false);
  mockUsesPlatform.mockReturnValue(false);
  mockLastKnown.mockResolvedValue(null);
  mockServices.mockResolvedValue(true);
});

describe("the permission answer", () => {
  it.each([
    [LocalPermissionStatus.GRANTED, true, PERMISSION_ANSWER.GRANTED],
    [LocalPermissionStatus.DENIED, true, PERMISSION_ANSWER.DENIED],
    [LocalPermissionStatus.DENIED, false, PERMISSION_ANSWER.BLOCKED],
  ])("logs status %s with canAskAgain %s as %s", async (status, canAskAgain, answer) => {
    mockRequest.mockResolvedValue({ status, canAskAgain, android: { accuracy: "coarse" } });

    await requestLocationPermission();

    expect(mockEvent).toHaveBeenCalledWith(LOG_EVENT.LOCATION_PERMISSION_ANSWERED, {
      answer,
      precision: PERMISSION_PRECISION.APPROXIMATE,
      provider: LOCATION_PROVIDER.SYSTEM,
    });
  });

  it("logs a request that threw as failed, with its error", async () => {
    const error = new Error("activity gone");
    mockRequest.mockRejectedValue(error);

    await expect(requestLocationPermission()).resolves.toEqual({ granted: false, error });

    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.LOCATION_PERMISSION_ANSWERED,
      {
        answer: PERMISSION_ANSWER.FAILED,
        precision: PERMISSION_PRECISION.UNKNOWN,
        provider: LOCATION_PROVIDER.SYSTEM,
      },
      error
    );
  });

  it("names Huawei Location Kit when it reads the position", async () => {
    mockUsesHms.mockReturnValue(true);
    mockRequest.mockResolvedValue({ status: LocalPermissionStatus.GRANTED, canAskAgain: true });

    await requestLocationPermission();

    expect(written()).toEqual([
      [
        LOG_EVENT.LOCATION_PERMISSION_ANSWERED.name,
        expect.objectContaining({ provider: LOCATION_PROVIDER.HMS }),
      ],
    ]);
  });

  it("names the platform provider when LocationManager reads the position", async () => {
    mockUsesPlatform.mockReturnValue(true);
    mockRequest.mockResolvedValue({ status: LocalPermissionStatus.GRANTED, canAskAgain: true });

    await requestLocationPermission();

    expect(written()).toEqual([
      [
        LOG_EVENT.LOCATION_PERMISSION_ANSWERED.name,
        expect.objectContaining({ provider: LOCATION_PROVIDER.PLATFORM }),
      ],
    ]);
  });
});

describe("permissionPrecisionOf", () => {
  it.each([
    [{ android: { accuracy: "fine" as const } }, PERMISSION_PRECISION.PRECISE],
    [{ android: { accuracy: "none" as const } }, PERMISSION_PRECISION.NONE],
    [{ ios: { accuracy: "full" as const } }, PERMISSION_PRECISION.PRECISE],
    [{ ios: { accuracy: "reduced" as const } }, PERMISSION_PRECISION.APPROXIMATE],
    [{}, PERMISSION_PRECISION.UNKNOWN],
  ])("reads %j as %s", (answer, precision) => {
    expect(permissionPrecisionOf(answer)).toBe(precision);
  });
});

describe("accuracyClassOf", () => {
  it.each([
    [12, ACCURACY_CLASS.FINE],
    [100, ACCURACY_CLASS.FINE],
    [101, ACCURACY_CLASS.COARSE],
    [3000, ACCURACY_CLASS.COARSE],
    [3001, ACCURACY_CLASS.ROUGH],
    [null, ACCURACY_CLASS.UNKNOWN],
    [Number.NaN, ACCURACY_CLASS.UNKNOWN],
  ])("puts %s m in %s", (meters, band) => {
    expect(accuracyClassOf(meters)).toBe(band);
  });
});

describe("a device fix", () => {
  const GRANTED = { status: LocalPermissionStatus.GRANTED, canAskAgain: true };

  it("logs the provider, source and accuracy band, never the position", async () => {
    mockCheck.mockResolvedValue(GRANTED);
    mockPosition.mockResolvedValue(fixWith(1500));

    await readLocation();

    expect(mockEvent).toHaveBeenCalledWith(LOG_EVENT.LOCATION_FIX, {
      provider: LOCATION_PROVIDER.SYSTEM,
      source: FIX_SOURCE.FRESH,
      accuracy: ACCURACY_CLASS.COARSE,
    });
  });

  it("logs a cached fallback as the last known fix", async () => {
    mockCheck.mockResolvedValue(GRANTED);
    mockPosition.mockRejectedValue(new Error("no fix"));
    mockLastKnown.mockResolvedValue({ ...fixWith(null), timestamp: Date.now() });

    await readLocation();

    expect(mockEvent).toHaveBeenCalledWith(LOG_EVENT.LOCATION_FIX, {
      provider: LOCATION_PROVIDER.SYSTEM,
      source: FIX_SOURCE.LAST_KNOWN,
      accuracy: ACCURACY_CLASS.UNKNOWN,
    });
  });

  it("logs a failed read with its kind and the native cause", async () => {
    const cause = new Error("provider gone");
    mockCheck.mockResolvedValue(GRANTED);
    mockPosition.mockRejectedValue(cause);
    mockServices.mockResolvedValue(false);

    await expect(readLocation()).rejects.toThrow();

    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.LOCATION_FIX_FAILED,
      { provider: LOCATION_PROVIDER.SYSTEM, failure: LOCATION_FAILURE.SERVICES_OFF },
      cause
    );
  });

  it("logs no fix event when the permission is refused", async () => {
    mockCheck.mockResolvedValue({ status: LocalPermissionStatus.DENIED, canAskAgain: true });

    await expect(readLocation()).rejects.toThrow();

    expect(mockEvent).not.toHaveBeenCalled();
  });
});

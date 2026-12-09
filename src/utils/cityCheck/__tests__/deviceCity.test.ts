import { CITY_ROW_TRUST_KM } from "@/constants/CityCheck";
import { JEDDAH_ROW } from "@/test-helpers/cityRows";
import type { CitySearchResult } from "@/types/cities";
import type { Coords } from "@/types/location";
import { cityForDevice } from "@/utils/cityCheck/deviceCity";

const mockFindNearestCity = jest.fn();
const mockCitiesWithin = jest.fn();
const mockCountryUsesZone = jest.fn();
let mockPhoneZone: string | null = "Asia/Riyadh";

jest.mock("@/services/cities-db", () => ({
  CitiesDB: {
    findNearestCity: (...args: unknown[]) => mockFindNearestCity(...args),
    citiesWithin: (...args: unknown[]) => mockCitiesWithin(...args),
    countryUsesZone: (...args: unknown[]) => mockCountryUsesZone(...args),
  },
}));
jest.mock("@/utils/phoneZone", () => ({ readPhoneZone: () => mockPhoneZone }));

const JEDDAH_POINT: Coords = { latitude: 21.5433, longitude: 39.1728 };
const NOW = Date.UTC(2026, 11, 9, 12);

const rowIn = (
  timezone: string,
  gid = 1,
  countryCode = JEDDAH_ROW.countryCode
): CitySearchResult => ({
  ...JEDDAH_ROW,
  gid,
  timezone,
  countryCode,
});

const near = (...cities: CitySearchResult[]) =>
  mockCitiesWithin.mockResolvedValue(cities.map((city, i) => ({ city, distanceKm: i + 1 })));

beforeEach(() => {
  mockFindNearestCity.mockReset();
  mockCitiesWithin.mockReset();
  mockCountryUsesZone.mockReset();
  mockCountryUsesZone.mockResolvedValue(false);
  mockPhoneZone = "Asia/Riyadh";
  mockFindNearestCity.mockResolvedValue({ city: JEDDAH_ROW, distanceKm: 3 });
  near(JEDDAH_ROW);
});

it("names the place from the row when every check holds", async () => {
  await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBe(JEDDAH_ROW);
  expect(mockCitiesWithin).toHaveBeenCalledWith(
    JEDDAH_POINT.latitude,
    JEDDAH_POINT.longitude,
    CITY_ROW_TRUST_KM
  );
});

it("trusts neighbours in another zone with the same offsets all year", async () => {
  near(JEDDAH_ROW, rowIn("Asia/Kuwait", 2), rowIn("Asia/Baghdad", 3));
  await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBe(JEDDAH_ROW);
});

describe("each check failing alone", () => {
  it("no row within 25 km", async () => {
    mockFindNearestCity.mockResolvedValue({ city: JEDDAH_ROW, distanceKm: CITY_ROW_TRUST_KM + 1 });
    await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
  });

  it("a neighbour's offset differs now", async () => {
    near(JEDDAH_ROW, rowIn("Africa/Cairo", 2));
    await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
  });

  it("a neighbour's offset differs in one season only", async () => {
    const madrid = rowIn("Europe/Madrid");
    mockFindNearestCity.mockResolvedValue({ city: madrid, distanceKm: 3 });
    near(madrid, rowIn("Africa/Algiers", 2));
    mockPhoneZone = "Europe/Madrid";
    // December agrees (+1 both); July does not (+2 against +1).
    await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
  });

  it("a neighbour's offset differs today only", async () => {
    // Casablanca keeps +0 through Ramadan; Lagos keeps +1. January and July agree.
    const lagos = rowIn("Africa/Lagos");
    mockFindNearestCity.mockResolvedValue({ city: lagos, distanceKm: 3 });
    near(lagos, rowIn("Africa/Casablanca", 2));
    mockPhoneZone = "Africa/Lagos";
    await expect(cityForDevice(JEDDAH_POINT, Date.UTC(2026, 2, 1, 12))).resolves.toBeNull();
  });

  it("a neighbour's offset differs by a quarter hour", async () => {
    const kolkata = rowIn("Asia/Kolkata");
    mockFindNearestCity.mockResolvedValue({ city: kolkata, distanceKm: 3 });
    near(kolkata, rowIn("Asia/Kathmandu", 2));
    mockPhoneZone = "Asia/Kolkata";
    await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
  });

  it("a neighbour is in another country with the same offset", async () => {
    // Al Ain beside Buraimi: Asia/Dubai and Asia/Muscat both keep +4.
    const alAin = rowIn("Asia/Dubai", 1, "AE");
    mockFindNearestCity.mockResolvedValue({ city: alAin, distanceKm: 3 });
    near(alAin, rowIn("Asia/Muscat", 2, "OM"));
    mockPhoneZone = "Asia/Dubai";
    await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
  });

  it("the phone's zone has another offset", async () => {
    mockPhoneZone = "Europe/London";
    await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
  });

  it("the phone's zone is not used in the row's country", async () => {
    // Only Al Ain is in reach, yet the phone keeps Oman's clock.
    const alAin = rowIn("Asia/Dubai", 1, "AE");
    mockFindNearestCity.mockResolvedValue({ city: alAin, distanceKm: 3 });
    near(alAin);
    mockPhoneZone = "Asia/Muscat";
    await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
    expect(mockCountryUsesZone).toHaveBeenCalledWith("AE", "Asia/Muscat");
  });
});

it("accepts a phone zone of the row's country under another name", async () => {
  mockPhoneZone = "Asia/Aden";
  mockCountryUsesZone.mockResolvedValue(true);
  await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBe(JEDDAH_ROW);
});

it("asks nothing of the country when the phone keeps the row's zone", async () => {
  await cityForDevice(JEDDAH_POINT, NOW);
  expect(mockCountryUsesZone).not.toHaveBeenCalled();
});

it.each<[string, () => void]>([
  ["the phone's zone is unreadable", () => (mockPhoneZone = null)],
  ["the phone's zone is unknown", () => (mockPhoneZone = "Mars/Olympus")],
  ["the phone's zone is empty", () => (mockPhoneZone = "")],
  ["the phone's zone is an offset, not a zone", () => (mockPhoneZone = "UTC+3")],
  [
    "the row's zone is unknown",
    () => {
      const unknown = rowIn("Mars/Olympus");
      mockFindNearestCity.mockResolvedValue({ city: unknown, distanceKm: 3 });
      near(unknown);
    },
  ],
  ["the nearest lookup throws", () => mockFindNearestCity.mockRejectedValue(new Error("db"))],
  ["the neighbour lookup throws", () => mockCitiesWithin.mockRejectedValue(new Error("db"))],
  [
    "the country lookup throws",
    () => {
      mockPhoneZone = "Asia/Aden";
      mockCountryUsesZone.mockRejectedValue(new Error("db"));
    },
  ],
])("falls back when %s", async (_case, arrange) => {
  arrange();
  await expect(cityForDevice(JEDDAH_POINT, NOW)).resolves.toBeNull();
});

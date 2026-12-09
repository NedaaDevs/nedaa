import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import type { ReverseGeocodeParams, ReverseGeocodeResponse } from "@/types/geocode";
import { DUBAI_CITY } from "@/test-helpers/place";
import { RIYADH_ZONE } from "@/test-helpers/prayerDay";
import { JEDDAH_ROW } from "@/test-helpers/cityRows";
import type { CitySearchResult } from "@/types/cities";
import { cityForDevice } from "@/utils/cityCheck/deviceCity";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

jest.mock("@/utils/cityCheck/deviceCity", () => ({ cityForDevice: jest.fn() }));
const mockCityForDevice = jest.mocked(cityForDevice);

const NAMES: Record<string, { city: string; countryName: string }> = {
  [AppLocale.AR]: { city: "الرياض", countryName: "السعودية" },
  [AppLocale.EN]: { city: "Riyadh", countryName: "Saudi Arabia" },
};

/** Each lookup waits for the test to answer, so answers land in any order. */
const pending = new Map<string, () => void>();
const reverseGeocode = jest.fn(
  (params: ReverseGeocodeParams) =>
    new Promise<ReverseGeocodeResponse>((resolve) => {
      pending.set(params.locale, () => resolve({ ...NAMES[params.locale], timezone: RIYADH_ZONE }));
    })
);

/** Answers the lookup for `locale` once it has been asked. */
const answer = async (locale: AppLocale) => {
  while (!pending.has(locale)) await new Promise((resolve) => setImmediate(resolve));
  pending.get(locale)?.();
};

const lookUpIn = (locale: AppLocale) => {
  useAppStore.setState({ locale });
  return useLocationStore.getState().updateAddressTranslation();
};

describe("updateAddressTranslation", () => {
  beforeEach(() => {
    pending.clear();
    reverseGeocode.mockClear();
    mockCityForDevice.mockReset();
    mockCityForDevice.mockResolvedValue(null);
    useLocationStore.setState({ localizedLocation: { city: "", country: "" }, reverseGeocode });
  });

  // Arabic then English in quick succession; the Arabic answer arrives last.
  it("drops an answer for a language no longer in use", async () => {
    const arabic = lookUpIn(AppLocale.AR);
    const english = lookUpIn(AppLocale.EN);

    await answer(AppLocale.EN);
    await english;
    await answer(AppLocale.AR);
    await arabic;

    expect(useLocationStore.getState().localizedLocation).toEqual({
      city: "Riyadh",
      country: "Saudi Arabia",
    });
  });

  it("keeps an answer for the language in use", async () => {
    const arabic = lookUpIn(AppLocale.AR);

    await answer(AppLocale.AR);

    await expect(arabic).resolves.toBe(true);
    expect(useLocationStore.getState().localizedLocation.city).toBe("الرياض");
  });

  it("drops an answer for a place replaced while it was asked", async () => {
    const arabic = lookUpIn(AppLocale.AR);
    useLocationStore.getState().setManualLocation(DUBAI_CITY);

    await answer(AppLocale.AR);

    await expect(arabic).resolves.toBe(false);
    expect(useLocationStore.getState().localizedLocation).toEqual({
      city: DUBAI_CITY.name,
      country: DUBAI_CITY.country.name,
    });
    expect(useLocationStore.getState().locationDetails.timezone).toBe(DUBAI_CITY.timezone);
  });

  describe("a place a city row names", () => {
    const ROW: CitySearchResult = {
      ...JEDDAH_ROW,
      names: { ar: "جدة", ur: "جدہ", ms: "Jeddah" },
      country: {
        name: "Saudi Arabia",
        names: { ar: "السعودية", ur: "سعودی عرب", ms: "Arab Saudi" },
      },
    };

    // The times named another zone for the place: a rename must not undo it.
    const TIMES_ZONE = "Asia/Aden";

    beforeEach(() => {
      mockCityForDevice.mockResolvedValue(ROW);
      useLocationStore.setState({ locationMode: LocationMode.DEVICE });
      useLocationStore.getState().setTimezone(TIMES_ZONE);
    });

    it.each([
      [AppLocale.EN, "Jeddah", "Saudi Arabia"],
      [AppLocale.AR, "جدة", "السعودية"],
      [AppLocale.UR, "جدہ", "سعودی عرب"],
      [AppLocale.MS, "Jeddah", "Arab Saudi"],
    ])("renames in %s from the row, asking no server", async (locale, city, country) => {
      await expect(lookUpIn(locale)).resolves.toBe(true);
      expect(useLocationStore.getState().localizedLocation).toEqual({ city, country });
      expect(useLocationStore.getState().locationDetails.timezone).toBe(TIMES_ZONE);
      expect(reverseGeocode).not.toHaveBeenCalled();
    });

    it("leaves a chosen city's name to the server, not the list", async () => {
      useLocationStore.setState({ locationMode: LocationMode.MANUAL });
      const english = lookUpIn(AppLocale.EN);
      await answer(AppLocale.EN);
      await expect(english).resolves.toBe(true);
      expect(mockCityForDevice).not.toHaveBeenCalled();
      expect(useLocationStore.getState().localizedLocation.city).toBe("Riyadh");
    });

    it("drops a row's names once the place has moved", async () => {
      let land: (row: CitySearchResult) => void = () => {};
      mockCityForDevice.mockReturnValueOnce(new Promise((resolve) => (land = resolve)));
      const english = lookUpIn(AppLocale.EN);
      useLocationStore.setState((state) => ({ placeRevision: state.placeRevision + 1 }));
      land(ROW);
      await expect(english).resolves.toBe(false);
      expect(useLocationStore.getState().localizedLocation).toEqual({ city: "", country: "" });
    });

    it("drops a row's names for a language no longer in use", async () => {
      const arabic = lookUpIn(AppLocale.AR);
      useAppStore.setState({ locale: AppLocale.EN });
      await expect(arabic).resolves.toBe(false);
      expect(useLocationStore.getState().localizedLocation).toEqual({ city: "", country: "" });
    });
  });
});

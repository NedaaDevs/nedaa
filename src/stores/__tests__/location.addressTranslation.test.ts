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

/** A lookup's failure: the server could not be reached. */
const OFFLINE = new Error("network unreachable");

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

describe("the language the place's name is in", () => {
  const SAVED_POINT = { latitude: 24.7136, longitude: 46.6753 };

  /** A device place named in English, under the app's `locale`. */
  const englishNameUnder = (locale: AppLocale) => {
    useAppStore.setState({ locale });
    useLocationStore.setState({
      locationMode: LocationMode.DEVICE,
      manualLocation: null,
      lastKnownCoords: SAVED_POINT,
      localizedLocation: { city: "Riyadh", country: "Saudi Arabia" },
      localizedLocale: AppLocale.EN,
      previousPlace: null,
    });
  };

  beforeEach(() => {
    pending.clear();
    reverseGeocode.mockClear();
    mockCityForDevice.mockReset();
    mockCityForDevice.mockResolvedValue(null);
    useLocationStore.setState({ reverseGeocode, nameMisses: [] });
  });

  it("is recorded with the name a lookup writes", async () => {
    const arabic = lookUpIn(AppLocale.AR);
    await answer(AppLocale.AR);
    await arabic;

    expect(useLocationStore.getState().localizedLocale).toBe(AppLocale.AR);
  });

  it("looks a name in another language up again", async () => {
    englishNameUnder(AppLocale.AR);

    const refresh = useLocationStore.getState().refreshPlaceName();
    await answer(AppLocale.AR);

    await expect(refresh).resolves.toBe(true);
    expect(useLocationStore.getState().localizedLocation.city).toBe("الرياض");
    expect(useLocationStore.getState().localizedLocale).toBe(AppLocale.AR);
  });

  // Every return to the app refreshes; a failed name waits for a retry.
  it("asks a failed lookup again only on a retry", async () => {
    englishNameUnder(AppLocale.AR);
    reverseGeocode.mockImplementationOnce(() => Promise.reject(OFFLINE));

    await expect(useLocationStore.getState().refreshPlaceName()).resolves.toBe(false);
    expect(useLocationStore.getState().localizedLocale).toBe(AppLocale.EN);

    await expect(useLocationStore.getState().refreshPlaceName()).resolves.toBe(false);
    expect(reverseGeocode).toHaveBeenCalledTimes(1);

    const again = useLocationStore.getState().refreshPlaceName({ retry: true });
    await answer(AppLocale.AR);
    await expect(again).resolves.toBe(true);
    expect(reverseGeocode).toHaveBeenCalledTimes(2);
  });

  // The reader asked for nothing, so a failure shows no network banner.
  it("asks the server quietly", async () => {
    englishNameUnder(AppLocale.AR);

    const refresh = useLocationStore.getState().refreshPlaceName();
    await answer(AppLocale.AR);
    await refresh;

    expect(reverseGeocode).toHaveBeenCalledWith(expect.objectContaining({ locale: AppLocale.AR }), {
      quiet: true,
    });
  });

  // A city change offline holds the old place on screen until its times land.
  it("renames a held previous place too", async () => {
    englishNameUnder(AppLocale.AR);
    useLocationStore.setState({
      previousPlace: {
        coords: { ...useLocationStore.getState().locationDetails.coords, ...SAVED_POINT },
        address: null,
        timezone: RIYADH_ZONE,
        fixSource: null,
        fixedAt: null,
        countryCode: null,
        localizedLocation: { city: "Riyadh", country: "Saudi Arabia" },
        localizedLocale: AppLocale.EN,
        locationMode: LocationMode.DEVICE,
        manualLocation: null,
      },
      localizedLocale: AppLocale.AR,
    });

    const refresh = useLocationStore.getState().refreshPlaceName();
    await answer(AppLocale.AR);
    await refresh;

    expect(useLocationStore.getState().previousPlace?.localizedLocation.city).toBe("الرياض");
    expect(useLocationStore.getState().previousPlace?.localizedLocale).toBe(AppLocale.AR);
  });

  it("asks nothing for a name already in the app's language", async () => {
    englishNameUnder(AppLocale.EN);

    await expect(useLocationStore.getState().refreshPlaceName()).resolves.toBe(false);
    expect(reverseGeocode).not.toHaveBeenCalled();
  });

  // A chosen city the list names in the language draws its own names.
  it("asks nothing for a chosen city", async () => {
    englishNameUnder(AppLocale.AR);
    useLocationStore.setState({ locationMode: LocationMode.MANUAL, manualLocation: DUBAI_CITY });

    await expect(useLocationStore.getState().refreshPlaceName()).resolves.toBe(false);
    expect(reverseGeocode).not.toHaveBeenCalled();
  });

  it("asks nothing before any place is saved", async () => {
    englishNameUnder(AppLocale.AR);
    useLocationStore.setState({ lastKnownCoords: null });

    await expect(useLocationStore.getState().refreshPlaceName()).resolves.toBe(false);
    expect(reverseGeocode).not.toHaveBeenCalled();
  });

  // Start and a return to the foreground can land together.
  it("asks once for one language while a lookup is in flight", async () => {
    englishNameUnder(AppLocale.AR);

    const first = useLocationStore.getState().refreshPlaceName();
    const second = useLocationStore.getState().refreshPlaceName();
    await answer(AppLocale.AR);

    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(reverseGeocode).toHaveBeenCalledTimes(1);
  });

  // The first answer names the old point and is dropped; the new one is asked.
  it("asks again for a place that moved while a lookup was in flight", async () => {
    englishNameUnder(AppLocale.AR);

    void useLocationStore.getState().refreshPlaceName();
    useLocationStore.setState((state) => ({ placeRevision: state.placeRevision + 1 }));
    void useLocationStore.getState().refreshPlaceName();
    await new Promise((resolve) => setImmediate(resolve));

    expect(reverseGeocode).toHaveBeenCalledTimes(2);
  });

  // 2.x and earlier 3.x saves carry no language for the name.
  it("is unknown on a save without it, so the name is looked up", async () => {
    const { merge } = useLocationStore.persist.getOptions();
    const restored = merge?.(
      {
        localizedLocation: { city: "Riyadh", country: "Saudi Arabia" },
        lastKnownCoords: SAVED_POINT,
        locationMode: LocationMode.DEVICE,
        autoUpdateLocation: true,
      },
      { ...useLocationStore.getState(), localizedLocale: null }
    );
    expect(restored?.localizedLocale).toBeNull();

    useAppStore.setState({ locale: AppLocale.EN });
    useLocationStore.setState({ ...restored, manualLocation: null, previousPlace: null });
    const refresh = useLocationStore.getState().refreshPlaceName();
    await answer(AppLocale.EN);
    await expect(refresh).resolves.toBe(true);
  });
});

// A chosen city's names come from the cities list; the server names it only
// in a language the list has no name for.
describe("a chosen city without a name in the app's language", () => {
  const NO_NAMES = { ar: null, ur: null, ms: null };
  const UNNAMED_CITY = {
    ...DUBAI_CITY,
    names: NO_NAMES,
    country: { ...DUBAI_CITY.country, names: NO_NAMES },
  };

  beforeEach(() => {
    pending.clear();
    reverseGeocode.mockClear();
    useAppStore.setState({ locale: AppLocale.AR });
    // The city before is one the list names, so only the new one is asked.
    useLocationStore.setState({
      reverseGeocode,
      previousPlace: null,
      nameMisses: [],
      locationMode: LocationMode.MANUAL,
      manualLocation: DUBAI_CITY,
    });
  });

  it("is named by the server once chosen, and keeps its own zone", async () => {
    useLocationStore.getState().setManualLocation(UNNAMED_CITY);
    const named = useLocationStore.getState().refreshPlaceName();
    await answer(AppLocale.AR);

    await expect(named).resolves.toBe(true);
    expect(useLocationStore.getState().localizedLocation.city).toBe("الرياض");
    expect(useLocationStore.getState().localizedLocale).toBe(AppLocale.AR);
    expect(useLocationStore.getState().locationDetails.timezone).toBe(DUBAI_CITY.timezone);
  });

  it("asks nothing in a language the list names it in", async () => {
    useAppStore.setState({ locale: AppLocale.EN });
    useLocationStore.getState().setManualLocation(UNNAMED_CITY);

    await expect(useLocationStore.getState().refreshPlaceName()).resolves.toBe(false);
    expect(reverseGeocode).not.toHaveBeenCalled();
  });
});

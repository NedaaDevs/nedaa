import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

// A shot draws the seeded names, so a server answer never replaces them.
it("looks no name up in a screenshot build", async () => {
  const reverseGeocode = jest.fn();
  useAppStore.setState({ locale: AppLocale.UR });
  useLocationStore.setState({
    reverseGeocode,
    locationMode: LocationMode.MANUAL,
    manualLocation: null,
    lastKnownCoords: { latitude: 21.4225, longitude: 39.8262 },
    localizedLocation: { city: "Makkah", country: "Saudi Arabia" },
    localizedLocale: AppLocale.EN,
  });

  await expect(useLocationStore.getState().refreshPlaceName({ retry: true })).resolves.toBe(false);
  expect(reverseGeocode).not.toHaveBeenCalled();
});

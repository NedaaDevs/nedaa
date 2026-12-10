import { LocationMode } from "@/enums/location";
import { SCREENSHOT_LOCALES, SCREENSHOT_PLACE, PRAYER_TIMES_PRESET } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { getPreset } from "@/screenshot-mode/presets";
import { seedScreenshotState } from "@/screenshot-mode/seedScreenshotState";
import { useLocationStore } from "@/stores/location";

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));

// A device position would open the system location dialog over the captured screen.
it("seeds the city as a manual pick, so nothing reads the device position", () => {
  useLocationStore.setState({ locationMode: LocationMode.DEVICE });

  seedScreenshotState(SCREENSHOT_LOCALES[0]);

  expect(useLocationStore.getState().locationMode).toBe(LocationMode.MANUAL);
});

// The first prayer-time load can run before the deep link seeds the city.
it("starts a screenshot build in manual mode", () => {
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useLocationStore: freshStore } = require("@/stores/location");
    expect(freshStore.getState().locationMode).toBe(LocationMode.MANUAL);
  });
});

// A saved DEVICE mode is restored after the first render and must not win.
it("keeps manual mode when saved state is restored in a screenshot build", () => {
  const { merge } = useLocationStore.persist.getOptions();
  const current = useLocationStore.getState();

  const restored = merge?.({ locationMode: LocationMode.DEVICE }, current);

  expect(restored?.locationMode).toBe(LocationMode.MANUAL);
});

describe("the Istanbul place", () => {
  it("seeds the city, its time zone and its names from the cities list", () => {
    seedScreenshotState(AppLocale.AR, SCREENSHOT_PLACE.ISTANBUL);

    const { locationDetails, localizedLocation } = useLocationStore.getState();
    expect(locationDetails.coords?.latitude).toBeCloseTo(41.014, 3);
    expect(locationDetails.coords?.longitude).toBeCloseTo(28.95, 2);
    expect(locationDetails.timezone).toBe("Europe/Istanbul");
    expect(localizedLocation).toEqual({ city: "اسطنبول", country: "تركيا" });
  });

  // App start seeds again with no shot in hand, after the router may have.
  it("stays when app start seeds again with no place", () => {
    seedScreenshotState(AppLocale.AR, SCREENSHOT_PLACE.ISTANBUL);
    seedScreenshotState();

    expect(useLocationStore.getState().localizedLocation).toEqual({
      city: "اسطنبول",
      country: "تركيا",
    });
  });

  // A fetch started for the old city checks the revision before it writes.
  it("moves the place revision on, but only when the city changes", () => {
    seedScreenshotState(AppLocale.EN, SCREENSHOT_PLACE.MAKKAH);
    const before = useLocationStore.getState().placeRevision;

    seedScreenshotState(AppLocale.EN, SCREENSHOT_PLACE.ISTANBUL);
    seedScreenshotState();

    expect(useLocationStore.getState().placeRevision).toBe(before + 1);
  });

  it("is the place the Istanbul prayer-times preset names", () => {
    const seed = getPreset("prayer-times", PRAYER_TIMES_PRESET.ISTANBUL_DHUHR);
    expect(seed?.place).toBe(SCREENSHOT_PLACE.ISTANBUL);
    expect(getPreset("prayer-times", PRAYER_TIMES_PRESET.MAKKAH_DHUHR_2H14M)?.place).toBe(
      undefined
    );
  });
});

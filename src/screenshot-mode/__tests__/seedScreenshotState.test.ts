import { LocationMode } from "@/enums/location";
import { SCREENSHOT_LOCALES, SCREENSHOT_PLACE, PRAYER_TIMES_PRESET } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { getPreset } from "@/screenshot-mode/presets";
import { seedScreenshotState } from "@/screenshot-mode/seedScreenshotState";
import { useAppStore } from "@/stores/app";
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

describe("the Madinah place", () => {
  it("seeds the city, its time zone and its names from the cities list", () => {
    seedScreenshotState(AppLocale.UR, SCREENSHOT_PLACE.MADINAH);

    const { locationDetails, localizedLocation } = useLocationStore.getState();
    expect(locationDetails.coords?.latitude).toBeCloseTo(24.469, 3);
    expect(locationDetails.coords?.longitude).toBeCloseTo(39.614, 3);
    expect(locationDetails.timezone).toBe("Asia/Riyadh");
    expect(localizedLocation).toEqual({ city: "مدینہ منورہ", country: "سعودی عرب" });
  });

  // App start seeds again with no shot in hand, after the router may have.
  it("stays when app start seeds again with no place", () => {
    seedScreenshotState(AppLocale.UR, SCREENSHOT_PLACE.MADINAH);
    // The router sets the shot's language after it seeds.
    useAppStore.setState({ locale: AppLocale.UR });
    seedScreenshotState();

    expect(useLocationStore.getState().localizedLocation).toEqual({
      city: "مدینہ منورہ",
      country: "سعودی عرب",
    });
  });

  // A fetch started for the old city checks the revision before it writes.
  it("moves the place revision on, but only when the city changes", () => {
    seedScreenshotState(AppLocale.EN, SCREENSHOT_PLACE.MAKKAH);
    const before = useLocationStore.getState().placeRevision;

    seedScreenshotState(AppLocale.EN, SCREENSHOT_PLACE.MADINAH);
    seedScreenshotState();

    expect(useLocationStore.getState().placeRevision).toBe(before + 1);
  });

  it("is named by no prayer-times preset, which all stay in Makkah", () => {
    expect(getPreset("prayer-times", PRAYER_TIMES_PRESET.MAKKAH_DHUHR_1H33M)?.place).toBe(
      undefined
    );
    expect(getPreset("prayer-times", PRAYER_TIMES_PRESET.MAKKAH_DHUHR_OTHER_TIMES)?.place).toBe(
      undefined
    );
  });
});

// A saved language restored after the seed, or one set in Settings, leaves no
// name from the seed's own language behind.
describe("the seeded names' language", () => {
  afterEach(() => {
    useAppStore.setState({ locale: AppLocale.EN });
  });

  it("follows the app's language when it changes after the seed", () => {
    useAppStore.setState({ locale: AppLocale.EN });
    seedScreenshotState(AppLocale.EN, SCREENSHOT_PLACE.MAKKAH);

    useAppStore.setState({ locale: AppLocale.AR });

    expect(useLocationStore.getState().localizedLocation).toEqual({
      city: "مكة المكرمة",
      country: "المملكة العربية السعودية",
    });
    expect(useLocationStore.getState().localizedLocale).toBe(AppLocale.AR);
  });

  it("names the place in the app's language when app start seeds with no arguments", () => {
    seedScreenshotState(AppLocale.EN, SCREENSHOT_PLACE.MAKKAH);
    useAppStore.setState({ locale: AppLocale.AR });

    seedScreenshotState();

    expect(useLocationStore.getState().localizedLocation.city).toBe("مكة المكرمة");
  });

  it("keeps the place when the language changes", () => {
    seedScreenshotState(AppLocale.EN, SCREENSHOT_PLACE.MADINAH);
    const revision = useLocationStore.getState().placeRevision;

    useAppStore.setState({ locale: AppLocale.UR });

    expect(useLocationStore.getState().localizedLocation.city).toBe("مدینہ منورہ");
    expect(useLocationStore.getState().placeRevision).toBe(revision);
  });
});

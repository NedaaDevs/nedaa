import {
  activeTier,
  citiesPackUrl,
  isPackOlder,
  shouldOfferFullPack,
} from "@/services/citiesDbStrategy";
import { CitiesTier } from "@/types/cities";
import { CITIES_PACK_VERSION, CITIES_PACK_BYTES, CITIES_FULL_CITY_COUNT } from "@/constants/Cities";

describe("activeTier", () => {
  test("uses the full pack once it is installed", () => {
    expect(activeTier(true)).toBe(CitiesTier.FULL);
  });

  test("falls back to the bundled seed when the full pack is absent", () => {
    expect(activeTier(false)).toBe(CitiesTier.SEED);
  });
});

describe("shouldOfferFullPack", () => {
  const offer = (fullInstalled: boolean, outdated: boolean, resultCount: number) =>
    shouldOfferFullPack({ fullInstalled, outdated, resultCount });

  test("offers the pack while only the seed is installed, even when results exist", () => {
    expect(offer(false, false, 12)).toBe(true);
  });

  test("offers the pack when a search returns nothing", () => {
    expect(offer(false, false, 0)).toBe(true);
  });

  test("never offers the pack once it is installed and current", () => {
    expect(offer(true, false, 0)).toBe(false);
    expect(offer(true, false, 12)).toBe(false);
  });

  test("offers an installed list older than the app's, as an update", () => {
    expect(offer(true, true, 12)).toBe(true);
  });
});

describe("isPackOlder", () => {
  test.each([
    ["v1", "v2", true],
    ["v2", "v2", false],
    ["v3", "v2", false],
    ["v9", "v10", true],
    [null, "v2", false],
    ["beta", "v2", false],
  ])("%s against %s is older: %s", (installed, current, older) => {
    expect(isPackOlder(installed, current)).toBe(older);
  });
});

describe("citiesPackUrl", () => {
  test("builds a versioned CDN path", () => {
    expect(citiesPackUrl("v1")).toBe("https://cdn.nedaa.dev/cities/v1/cities.db.gz");
  });

  test("keeps older packs reachable at their own path", () => {
    expect(citiesPackUrl("v2")).toBe("https://cdn.nedaa.dev/cities/v2/cities.db.gz");
  });

  test("uses the configured pack version by default", () => {
    expect(citiesPackUrl(CITIES_PACK_VERSION)).toContain(CITIES_PACK_VERSION);
  });
});

describe("pack constants", () => {
  test("the declared version is a v-prefixed artifact version, as the build script writes", () => {
    expect(CITIES_PACK_VERSION).toMatch(/^v\d+$/);
  });

  test("the declared size is close to the built artifact, so the disclosure is honest", () => {
    // Built pack measured at 6,072,972 bytes; allow drift from a rebuild.
    expect(CITIES_PACK_BYTES).toBeGreaterThan(5_500_000);
    expect(CITIES_PACK_BYTES).toBeLessThan(7_000_000);
  });

  test("the advertised city count matches the full dataset", () => {
    expect(CITIES_FULL_CITY_COUNT).toBe(69537);
  });
});

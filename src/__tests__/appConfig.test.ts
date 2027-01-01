import appConfig, { reachesStore } from "../../app.config";
import easJson from "../../eas.json";

type Profiles = Record<string, Record<string, unknown>>;

const PROFILES = Object.keys(easJson.build);

// Whether each build profile in eas.json can upload to a store.
const STORE: Record<string, boolean> = {
  development: false,
  preview: false,
  production: true,
  "production-hms": true,
  "production-apk": true,
  "production-foss-apk": true,
  "production-hms-apk": true,
};

const evaluate = (env: { flag: boolean; profile?: string }) => {
  process.env.EXPO_PUBLIC_SCREENSHOT_MODE = env.flag ? "1" : "";
  if (env.profile === undefined) delete process.env.EAS_BUILD_PROFILE;
  else process.env.EAS_BUILD_PROFILE = env.profile;
  return appConfig({ config: { name: "nedaa", slug: "nedaa", extra: {} } });
};

describe("app.config", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("names every eas.json build profile in this test", () => {
    expect(PROFILES.sort()).toEqual(Object.keys(STORE).sort());
  });

  it.each(PROFILES)("builds %s with screenshot mode off", (profile) => {
    expect(evaluate({ flag: false, profile }).extra.screenshotMode).toBe(false);
  });

  it.each(PROFILES)("refuses screenshot mode in %s only if it reaches a store", (profile) => {
    const build = () => evaluate({ flag: true, profile });
    if (STORE[profile]) expect(build).toThrow(/screenshot mode/i);
    else expect(build().extra.screenshotMode).toBe(true);
  });

  // Metro, jest and the capture script read the config outside any EAS build.
  it("keeps screenshot mode outside an EAS build", () => {
    expect(evaluate({ flag: true }).extra.screenshotMode).toBe(true);
  });

  describe("reachesStore", () => {
    const build: Profiles = {
      base: { distribution: "internal" },
      shared: { extends: "base", android: { distribution: "store" } },
      apk: { extends: "base", android: { buildType: "apk" } },
      plain: {},
    };

    it("follows extends to the distribution a profile inherits", () => {
      expect(reachesStore(build, "apk")).toBe(false);
    });

    it("counts a profile one platform sends to a store", () => {
      expect(reachesStore(build, "shared")).toBe(true);
    });

    it("treats an unset distribution as a store build, EAS's default", () => {
      expect(reachesStore(build, "plain")).toBe(true);
    });

    it("treats a profile eas.json does not have as a store build", () => {
      expect(reachesStore(build, "renamed")).toBe(true);
    });
  });
});

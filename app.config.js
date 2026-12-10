import easJson from "./eas.json";

// Merged over app.json on every build; the flag reaches the app through
// expo-constants, which Metro's cache cannot pin as it can an inlined env.

// The profile's own setting, else the one it extends; EAS allows 5 levels.
const inherited = (build, name, read, depth = 0) => {
  const profile = build[name];
  if (profile === undefined || depth > 5) return undefined;
  const own = read(profile);
  return own !== undefined ? own : inherited(build, profile.extends, read, depth + 1);
};

/** Whether a build profile can make a store build; unset means "store". */
export const reachesStore = (build, name) => {
  if (build[name] === undefined) return true;
  return ["android", "ios"].some((platform) => {
    const distribution =
      inherited(build, name, (profile) => profile[platform]?.distribution) ??
      inherited(build, name, (profile) => profile.distribution);
    return distribution !== "internal";
  });
};

// The env is read whole, so babel-preset-expo cannot inline the flag here.
const withScreenshotFlag = (config, env) => {
  const screenshotMode = env.EXPO_PUBLIC_SCREENSHOT_MODE === "1";
  // EAS sets the profile in every build job, cloud or local.
  const profile = env.EAS_BUILD_PROFILE;
  if (screenshotMode && profile !== undefined && reachesStore(easJson.build, profile)) {
    throw new Error(
      `Screenshot mode is on (EXPO_PUBLIC_SCREENSHOT_MODE=1) in the "${profile}" ` +
        "build, which can reach a store. Unset it and build again."
    );
  }
  return { ...config, extra: { ...config.extra, screenshotMode } };
};

export default ({ config }) => withScreenshotFlag(config, process.env);

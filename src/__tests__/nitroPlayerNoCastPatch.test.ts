import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// The player ships without Google Cast: a Gradle flag on Android, a podspec
// patch on iOS. These cases check the flag and the patch, not the build.

const read = (...path: string[]) => readFileSync(join(REPO_ROOT, ...path), "utf8");
const CAST_POD = /google-cast-sdk|GoogleCast/i;

describe("the audio player without Google Cast", () => {
  it("leaves the Cast pod out of the player's podspec", () => {
    const podspec = read("node_modules", "react-native-nitro-player", "NitroPlayer.podspec");
    expect(podspec).toMatch(/s\.dependency 'React-jsi'/);
    expect(podspec).not.toMatch(CAST_POD);
  });

  it("installs no Cast pod on iOS", () => {
    const lock = read("ios", "Podfile.lock");
    expect(lock).toMatch(/NitroPlayer/);
    expect(lock).not.toMatch(CAST_POD);
  });

  it("builds Android without Cast", () => {
    expect(read("android", "gradle.properties")).toMatch(/^nitroPlayerCastEnabled=false$/m);
  });
});

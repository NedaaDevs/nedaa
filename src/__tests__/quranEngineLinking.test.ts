import { execFileSync } from "node:child_process";
import path from "node:path";

import { PlatformType, type PlatformTypeValue } from "@/enums/app";

const REPO_ROOT = path.resolve(__dirname, "../..");
const AUTOLINKING_BIN = path.join(REPO_ROOT, "node_modules/expo/bin/autolinking");
const ENGINE = "@quran.ws/qvp-react-native";

type EngineLink = {
  android?: { buildTypes: string[]; packageImportPath: string; packageInstance: string };
  ios?: { configurations: string[] };
};

/** The engine's entry as the native builds read it: the autolinking config. */
const engineLink = (platform: PlatformTypeValue): EngineLink => {
  const output = execFileSync(
    "node",
    [AUTOLINKING_BIN, "react-native-config", "--platform", platform, "--json"],
    { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
  );
  return JSON.parse(output).dependencies[ENGINE].platforms;
};

// The default reader draws its pages with the engine, so a store build needs
// it linked; Classic draws without it. An empty list links every build type.
describe("the Quran engine's native linking", () => {
  it("links into every Android build type", () => {
    expect(engineLink(PlatformType.ANDROID).android?.buildTypes).toEqual([]);
  });

  // R8 sees a class the package list imports; one loaded by name it may strip.
  it("imports the engine's Android package directly, not by name", () => {
    const android = engineLink(PlatformType.ANDROID).android;
    expect(android?.packageImportPath).toBe("import ws.quran.qvp.rn.QvpPackage;");
    expect(android?.packageInstance).toBe("new QvpPackage()");
  });

  it("links into every iOS configuration", () => {
    expect(engineLink(PlatformType.IOS).ios?.configurations).toEqual([]);
  });
});

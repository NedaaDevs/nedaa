import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// metro.config.js drops console.log in any minified bundle, and the ready
// line is a console.log. These checks fail if a Release bundle gets minified.
const ROOT = path.resolve(import.meta.dir, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const requireFromRoot = createRequire(path.join(ROOT, "package.json"));
const moduleFile = (pkg: string, file: string) =>
  readFileSync(
    path.join(path.dirname(requireFromRoot.resolve(`${pkg}/package.json`)), file),
    "utf8"
  );

// Lines a Gradle or shell file runs, without its comments.
const liveLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("//") && !line.startsWith("#"));

describe("a Release bundle keeps the ready line", () => {
  test("Android builds with Hermes in every variant", () => {
    expect(liveLines(read("android/gradle.properties"))).toContain("hermesEnabled=true");
    const gradle = liveLines(read("android/app/build.gradle")).join("\n");
    expect(gradle).not.toContain("enableHermesOnlyInVariants");
    expect(gradle).not.toContain("extraPackagerArgs");
  });

  test("the React Native Gradle plugin turns minify off with Hermes", () => {
    const plugin = moduleFile(
      "@react-native/gradle-plugin",
      "react-native-gradle-plugin/src/main/kotlin/com/facebook/react/TaskConfiguration.kt"
    );
    expect(plugin).toContain("task.minifyEnabled.set(!isHermesEnabledInThisVariant)");
  });

  test("iOS builds with Hermes, and its bundle script turns minify off", () => {
    const pods = JSON.parse(read("ios/Podfile.properties.json"));
    expect(pods["expo.jsEngine"]).toBe("hermes");
    const script = liveLines(moduleFile("react-native", "scripts/react-native-xcode.sh"));
    expect(script).toContain("if [[ $USE_HERMES != false && $DEV == false ]]; then");
    expect(script).toContain('EXTRA_ARGS+=("--minify" "false")');
  });

  test("expo export:embed reads --minify false as false", async () => {
    const { resolveCustomBooleanArgsAsync } = requireFromRoot(
      "@expo/cli/build/src/utils/resolveArgs.js"
    );
    const parsed = await resolveCustomBooleanArgsAsync(
      ["--minify", "false"],
      {},
      { "--minify": Boolean }
    );
    expect(parsed.args["--minify"]).toBe(false);
  });
});

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// Prebuild copies app.json's Icon Composer file into the Xcode project and
// names it as the app icon. The committed copy must match its source.
const read = (...path: string[]) => readFileSync(join(REPO_ROOT, ...path), "utf8");

const PBXPROJ = read("ios", "nedaa.xcodeproj", "project.pbxproj");
const ICON_PATH: string = JSON.parse(read("app.json")).expo.ios.icon;
const ICON_FILE = basename(ICON_PATH);
const ICON_NAME = basename(ICON_PATH, ".icon");

/** The Xcode folder that holds the app's sources and assets. */
const APP_FOLDER = join("ios", "nedaa");

const filesIn = (folder: string): string[] =>
  readdirSync(join(REPO_ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(join(REPO_ROOT, folder).length + 1))
    .sort();

describe("the iOS app icon", () => {
  it("is an Icon Composer file", () => {
    expect(ICON_PATH).toMatch(/\.icon$/);
  });

  it("is the icon every build configuration compiles", () => {
    const names = [...PBXPROJ.matchAll(/ASSETCATALOG_COMPILER_APPICON_NAME = (\S+);/g)].map(
      ([, name]) => name
    );
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names)).toEqual(new Set([ICON_NAME]));
  });

  it("is a resource of the app target", () => {
    expect(PBXPROJ).toContain(`/* ${ICON_FILE} in Resources */`);
  });

  it("matches its source file by file", () => {
    const copy = join(APP_FOLDER, ICON_FILE);
    const source = ICON_PATH.replace(/^\.\//, "");
    expect(filesIn(copy)).toEqual(filesIn(source));
    for (const file of filesIn(source)) {
      expect(read(copy, file)).toBe(read(source, file));
    }
  });

  it("leaves no image-set icon beside it", () => {
    expect(existsSync(join(REPO_ROOT, APP_FOLDER, "Images.xcassets", "AppIcon.appiconset"))).toBe(
      false
    );
  });
});

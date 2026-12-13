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

/** The Xcode group and path prefix of that folder. */
const APP_FOLDER_NAME = "nedaa";

/** The product type of the app target, as against its extensions. */
const APP_PRODUCT_TYPE = "com.apple.product-type.application";

/** A pbxproj object id: 24 upper-case hex digits. */
const OBJECT_ID = "[0-9A-F]{24}";

// Every pbxproj object is "ID /* name */ = { … };", one line or a block.
const objectBody = (id: string): string =>
  PBXPROJ.match(new RegExp(`\\n\\t\\t${id} (?:/\\*[^*]*\\*/ )?= \\{([\\s\\S]*?)\\};\\n`))?.[1] ??
  "";

const objectIds = (isa: string): string[] =>
  [
    ...PBXPROJ.matchAll(new RegExp(`\\n\\t\\t(${OBJECT_ID}) [^\\n]*?= \\{\\s*isa = ${isa};`, "g")),
  ].map(([, id]) => id);

const listIn = (body: string, key: string): string[] =>
  [
    ...(body.match(new RegExp(`${key} = \\(([^)]*)\\);`))?.[1] ?? "").matchAll(
      new RegExp(OBJECT_ID, "g")
    ),
  ].map(([id]) => id);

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
    const fileRef = objectIds("PBXFileReference").find((id) =>
      objectBody(id).includes(`path = "${APP_FOLDER_NAME}/${ICON_FILE}";`)
    );
    const buildFile = objectIds("PBXBuildFile").find(
      (id) => fileRef && objectBody(id).includes(`fileRef = ${fileRef} `)
    );
    const appTarget = objectIds("PBXNativeTarget").find((id) =>
      objectBody(id).includes(`productType = "${APP_PRODUCT_TYPE}";`)
    );
    const phases = listIn(objectBody(appTarget ?? ""), "buildPhases");
    const resources = phases.find((id) => objectBody(id).includes("isa = PBXResourcesBuildPhase;"));
    expect(buildFile).toBeDefined();
    expect(listIn(objectBody(resources ?? ""), "files")).toContain(buildFile);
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

it("uses the current app mark in the Lock Screen launcher widget", () => {
  const catalog = join("ios", "NedaaWidget", "Assets.xcassets", "LauncherMark.imageset");
  const launcher = JSON.parse(read(catalog, "Contents.json"));
  const geometry = (svg: string) =>
    [...svg.matchAll(/<path\b[^>]*>/g)].map(([path]) => path.replace(/ fill="[^"]*"/g, ""));
  const appMark = geometry(read(ICON_PATH, "Assets", "mark.svg"));

  expect(appMark.length).toBeGreaterThan(0);
  expect(launcher.properties["template-rendering-intent"]).toBe("template");
  expect(geometry(read(catalog, launcher.images[0].filename))).toEqual(appMark);
});

import { readFileSync } from "node:fs";
import { extname, join } from "node:path";

import appJson from "../../app.json";
import { APP_SCHEME, DEV_LAUNCHER_SCHEME, RETIRED_APP_SCHEME } from "@/constants/App";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { escapeForRegExp, REPO_ROOT, trackedFiles } from "@/test-helpers/routeTree";
import { isAlarmLink, linkPath } from "@/utils/alarmLink";

const read = (path: string) => readFileSync(join(REPO_ROOT, path), "utf8");

const INFO_PLIST = "ios/nedaa/Info.plist";
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const APP_CONSTANTS = "src/constants/App.ts";
const SCREENSHOT_LINK_PARSER = "src/screenshot-mode/parseScreenshotDeepLink.ts";

const plistSchemes = [
  ...read(INFO_PLIST).matchAll(/<key>CFBundleURLSchemes<\/key>\s*<array>([\s\S]*?)<\/array>/g),
].flatMap(([, array]) => [...array.matchAll(/<string>(.*?)<\/string>/g)].map(([, name]) => name));

// MainActivity only: a scheme under <queries> is one the app looks up.
const mainActivity =
  read(MANIFEST).match(/<activity[^>]*android:name="\.MainActivity"[\s\S]*?<\/activity>/)?.[0] ??
  "";
const manifestSchemes = [...mainActivity.matchAll(/android:scheme="(.*?)"/g)].map(
  ([, name]) => name
);

/** Trees and files that build, register or parse a link. */
const LINK_ROOTS = [
  "app.json",
  "app.config.js",
  "src",
  "ios",
  "android",
  "modules",
  "plugins",
  "scripts",
  ".maestro",
  ".github",
];
const CODE = new Set([".swift", ".kt", ".java", ".m", ".mm", ".ts", ".tsx", ".js", ".sh"]);
const DATA = new Set([".json", ".xml", ".plist", ".yaml", ".yml", ".md"]);

const linkFiles = trackedFiles(LINK_ROOTS)
  .filter((path) => CODE.has(extname(path)) || DATA.has(extname(path)))
  .map((path) => ({ path, text: read(path) }));

/** Files known to build a link or hold the scheme, from every tree and language that does. */
const LINK_BUILDERS = [
  "ios/NedaaWidget/Services/AppLink.swift",
  "ios/NedaaWidget/Widgets/Qada/QadaHomeScreen.swift",
  "modules/expo-alarm/ios/AlarmObserver.swift",
  "modules/expo-alarm/android/src/main/java/expo/modules/alarm/AppLink.kt",
  "android/app/src/main/java/dev/nedaa/android/widgets/qada/QadaContent.kt",
  "scripts/screenshots/capture/request.ts",
];

const holders = (pattern: RegExp, files = linkFiles) =>
  files
    .filter(({ text }) => pattern.test(text))
    .map(({ path }) => path)
    .sort();

describe("the app's link scheme", () => {
  // The link reader ignores the scheme, so this registration is what lets a retired link reach the app.
  it("is registered first, beside the retired one, on both platforms, so links on either reach the app", () => {
    expect(appJson.expo.scheme).toEqual([APP_SCHEME, RETIRED_APP_SCHEME]);
    const registered = [APP_SCHEME, RETIRED_APP_SCHEME, DEV_LAUNCHER_SCHEME];
    expect([...new Set(plistSchemes)]).toEqual(registered);
    expect(manifestSchemes).toEqual(registered);
  });

  it("has no repeat in Info.plist: an iOS prebuild adds a harmless second one, delete it", () => {
    expect(plistSchemes).toEqual([...new Set(plistSchemes)]);
  });

  it("stays apart from the development launcher's, which Expo makes from the slug", () => {
    expect(DEV_LAUNCHER_SCHEME).toBe(`exp+${appJson.expo.slug}`);
  });

  it("is one name, with no per-platform scheme", () => {
    expect(appJson.expo.ios).not.toHaveProperty("scheme");
    expect(appJson.expo.android).not.toHaveProperty("scheme");
  });

  // The alarm pod and the widget extension are separate targets, so each holds a copy.
  it.each([
    ["ios/NedaaWidget/Services/AppLink.swift", /static let scheme = "([^"]+)"/],
    ["modules/expo-alarm/ios/AlarmObserver.swift", /let appScheme = "([^"]+)"/],
    [
      "modules/expo-alarm/android/src/main/java/expo/modules/alarm/AppLink.kt",
      /const val APP_SCHEME = "([^"]+)"/,
    ],
  ])("%s holds the same name", (path, constant) => {
    expect(read(path).match(constant)?.[1]).toBe(APP_SCHEME);
  });

  it("is never written by hand in a link", () => {
    const code = linkFiles.filter(({ path }) => CODE.has(extname(path)));
    // An empty result proves nothing unless the scan reads the files that build links.
    expect(code.map(({ path }) => path)).toEqual(expect.arrayContaining(LINK_BUILDERS));
    expect(holders(new RegExp(`${escapeForRegExp(APP_SCHEME)}:/`), code)).toEqual([]);
  });

  it("is the one every Maestro flow opens", () => {
    const opened = linkFiles
      .filter(({ path }) => path.startsWith(".maestro/"))
      .flatMap(({ text }) => [...text.matchAll(/openLink:\s*"?([^:"\s]+):/g)])
      .map(([, scheme]) => scheme);
    expect(new Set(opened)).toEqual(new Set([APP_SCHEME]));
  });
});

describe("the retired link scheme", () => {
  it("is named only where it is registered", () => {
    expect(holders(new RegExp(RETIRED_APP_SCHEME))).toEqual(
      [APP_CONSTANTS, INFO_PLIST, MANIFEST, "app.json"].sort()
    );
  });

  it("is read by the app only to accept a link", () => {
    const app = linkFiles.filter(({ path }) => !/\.test\.tsx?$/.test(path));
    expect(holders(/RETIRED_APP_SCHEME/, app)).toEqual([APP_CONSTANTS, SCREENSHOT_LINK_PARSER]);
  });

  // Links a widget placed by an older build still holds: Athkar, Qada and the app root.
  const OLDER_BUILD_LINKS = [
    [":///", BACK_DESTINATION.HOME.href],
    [":///athkar", BACK_DESTINATION.ATHKAR.href],
    [":///qada", BACK_DESTINATION.QADA.href],
  ] as const;

  it.each(
    [APP_SCHEME, RETIRED_APP_SCHEME].flatMap((scheme) =>
      OLDER_BUILD_LINKS.map(([rest, href]) => [`${scheme}${rest}`, href] as const)
    )
  )("%s reads as %s, not an alarm, in the app's link reader", (url, href) => {
    expect(linkPath(url)).toBe(href);
    expect(isAlarmLink(url)).toBe(false);
  });
});

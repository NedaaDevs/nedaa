import { readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_SCHEME } from "@/constants/App";
import { escapeForRegExp, readRoutes, REPO_ROOT, trackedFiles } from "@/test-helpers/routeTree";

/**
 * Pins the deep-link contract between the native layers and the Expo Router tree.
 *
 * Swift widgets and Kotlin alarm code write their navigation targets as string
 * literals after the scheme constant. No JavaScript change can reach those strings,
 * so renaming or moving a route file under src/app breaks widgets and alarms with no
 * error on either side.
 *
 * Every input is read from disk when the test runs — the native sources, app.json,
 * both native manifests and the route tree — so a rename on either side fails here
 * instead of on a device.
 */

/** Native trees that hold hardcoded link literals. */
const NATIVE_ROOTS = ["ios", "android", "modules"];

const NATIVE_SOURCE_FILE = /\.(swift|kt|java|m|mm|h)$/;

/**
 * Transport and platform schemes. They address the network, a bundled resource or
 * a ContentProvider, never the app's router, so they carry no route obligation.
 */
const PLATFORM_SCHEMES = new Set(["http", "https", "file", "data", "content", "android.resource"]);

/**
 * Schemes that never open the app, each with the reason. The last test re-verifies
 * the reason against the tree rather than accepting it.
 */
const INTENT_DISCRIMINATORS: Record<string, string> = {
  nedaa:
    "Not a link. It is the `data` URI on explicit Intents aimed at AlarmReceiver and AthanReceiver. Intent.filterEquals() compares action, data, type, component and categories but ignores extras, so the per-alarm URI is what keeps each alarm's PendingIntent distinct under FLAG_UPDATE_CURRENT. No Activity, intent-filter or route resolves it.",
};

type NativeLink = {
  /** Repo-relative path, for the failure message. */
  file: string;
  line: number;
  scheme: string;
  /** The literal as written, Swift string interpolation included. */
  raw: string;
};

/** Matches `scheme://rest` and stops at the closing quote or whitespace. */
const LINK_LITERAL = /([A-Za-z][A-Za-z0-9+.-]*):\/\/[^"'\s`]*/g;

/** The scheme constant as a Swift or Kotlin string interpolates it. */
const SCHEME_REFERENCE = /\\\((?:AppLink\.scheme|appScheme)\)|\$APP_SCHEME\b|\$\{APP_SCHEME\}/g;

const COMMENT_LINE = /^(\/\/|\/?\*)/;

/** The only other places the constant belongs: where it is declared or imported. */
const SCHEME_DECLARATION =
  /\b(?:let appScheme|const val APP_SCHEME) = |^import expo\.modules\.alarm\.APP_SCHEME$/;

/** Whether a line uses the scheme outside a whole `scheme://path` literal. */
const isSplitLink = (line: string) => {
  const literal = line.replace(SCHEME_REFERENCE, APP_SCHEME);
  return (
    (/\b(?:AppLink\.scheme|appScheme|APP_SCHEME)\b/.test(literal) &&
      !SCHEME_DECLARATION.test(line)) ||
    /":\//.test(literal) ||
    new RegExp(`"${escapeForRegExp(APP_SCHEME)}(?:"\\s*\\+|:[^"]*"\\s*\\+)`).test(literal)
  );
};

const nativeSources = trackedFiles(NATIVE_ROOTS)
  .filter((file) => NATIVE_SOURCE_FILE.test(file))
  .map((file) => ({ file, text: readFileSync(join(REPO_ROOT, file), "utf8") }));

const readNativeLinks = (): NativeLink[] =>
  nativeSources.flatMap(({ file, text }) => {
    const source = text.replace(SCHEME_REFERENCE, APP_SCHEME);
    return [...source.matchAll(LINK_LITERAL)]
      .filter((match) => !PLATFORM_SCHEMES.has(match[1]))
      .map((match) => ({
        file,
        line: source.slice(0, match.index).split("\n").length,
        scheme: match[1],
        raw: match[0],
      }));
  });

/**
 * A custom scheme has no authority component that Expo Router cares about: the
 * linking layer strips `scheme://` and treats the remainder, host included, as the
 * path. `app://alarm` and `app:///alarm` therefore both address `/alarm`.
 */
const toLinkPath = (raw: string) => {
  const afterScheme = raw.slice(raw.indexOf("://") + 3);
  const path = afterScheme.split(/[?#]/)[0].replace(/^\/+/, "").replace(/\/+$/, "");
  return `/${path}`.replace(/\/$/, "") || "/";
};

const readDeclaredSchemes = () => {
  const { expo } = JSON.parse(readFileSync(join(REPO_ROOT, "app.json"), "utf8"));
  const collect = (value: unknown) => {
    if (typeof value === "string") return [value];
    if (Array.isArray(value))
      return value.filter((entry): entry is string => typeof entry === "string");
    return [];
  };
  return new Set([
    ...collect(expo.scheme),
    ...collect(expo.ios?.scheme),
    ...collect(expo.android?.scheme),
  ]);
};

const describeLink = (link: NativeLink) => `${link.file}:${link.line}  ${link.raw}`;

const nativeLinks = readNativeLinks();
const routes = readRoutes();
const usedSchemes = [...new Set(nativeLinks.map((link) => link.scheme))].sort();

const opensApp = (scheme: string) => !(scheme in INTENT_DISCRIMINATORS);

describe("native deep-link contract", () => {
  it("finds the native link literals and the route tree", () => {
    // Guards the scanners themselves: a regex or a moved directory that silently
    // matches nothing would make every other assertion here pass vacuously.
    expect(nativeLinks.length).toBeGreaterThan(20);
    expect(routes.length).toBeGreaterThan(20);
    expect(usedSchemes).toContain(APP_SCHEME);
  });

  it("resolves every navigable native link to a registered route", () => {
    const failures = nativeLinks
      .filter((link) => opensApp(link.scheme))
      .flatMap((link) => {
        const linkPath = toLinkPath(link.raw);
        const match = routes.find((route) => route.matcher.test(linkPath));
        if (match) return [];
        return [
          [
            `Broken deep link at ${describeLink(link)}`,
            `  resolves to route path : ${linkPath}`,
            `  no route file matches it under src/app`,
            `  fix: restore the route, e.g. src/app${linkPath === "/" ? "/(tabs)/index.tsx" : `${linkPath}.tsx`} or src/app/(group)${linkPath}.tsx,`,
            `       or update the literal in ${link.file} to the route that replaced it.`,
          ].join("\n"),
        ];
      });

    expect(failures.join("\n\n")).toBe("");
  });

  it("builds every link as one literal, so the route check can read it", () => {
    const split = nativeSources.flatMap(({ file, text }) =>
      text
        .split("\n")
        .map((line, index) => ({ code: line.trim(), at: `${file}:${index + 1}` }))
        .filter(({ code }) => !COMMENT_LINE.test(code) && isSplitLink(code))
        .map(({ code, at }) => `${at}  ${code}`)
    );

    expect(split).toEqual([]);
  });

  it.each([
    'Uri.parse(APP_SCHEME + ":///qada")',
    "URL(string: AppLink.scheme + route)",
    "components.scheme = appScheme",
    'Uri.parse("dev.nedaa.app" + ":///qada")',
    'Uri.parse("$APP_SCHEME:///" + route)',
    "import expo.modules.alarm.APP_SCHEME as LINK",
  ])("reads `%s` as a split link", (line) => {
    expect(isSplitLink(line)).toBe(true);
  });

  it("declares every scheme that opens the app", () => {
    const declared = readDeclaredSchemes();
    const failures = usedSchemes
      .filter((scheme) => opensApp(scheme) && !declared.has(scheme))
      .map((scheme) => {
        const sites = nativeLinks.filter((link) => link.scheme === scheme).map(describeLink);
        return [
          `Undeclared scheme "${scheme}" used by native code:`,
          ...sites.map((site) => `  ${site}`),
          `  fix: add "${scheme}" to expo.scheme in app.json, or add it to INTENT_DISCRIMINATORS`,
          `       in this file with the reason it never opens the app.`,
        ].join("\n");
      });

    expect(failures.join("\n\n")).toBe("");
  });

  it("keeps the intent-discriminator schemes off the router", () => {
    // Proves the INTENT_DISCRIMINATORS reason instead of trusting it: each of these URIs
    // must sit on an explicit Intent aimed at a receiver class and must not be an
    // ACTION_VIEW intent. Turning one into a real link has to fail here, because it
    // would then need a declared scheme and a route.
    const failures = nativeLinks
      .filter((link) => !opensApp(link.scheme))
      .flatMap((link) => {
        const source = readFileSync(join(REPO_ROOT, link.file), "utf8").split("\n");
        const window = source.slice(Math.max(0, link.line - 13), link.line).join("\n");
        const lastIntent = window.lastIndexOf("Intent(");
        const construction = lastIntent === -1 ? "" : window.slice(lastIntent);
        const isExplicit =
          /^Intent\(\s*[A-Za-z_][\w.]*\s*,\s*[A-Za-z_][\w.]*::class\.java\s*\)/.test(construction);
        const isViewIntent = /ACTION_VIEW/.test(window);
        if (isExplicit && !isViewIntent) return [];
        return [
          [
            `${describeLink(link)} is treated as a PendingIntent discriminator, but the`,
            `  Intent around it is ${isViewIntent ? "an ACTION_VIEW intent" : "not an explicit receiver Intent"}.`,
            `  If this URI now opens the app it must be declared in app.json and resolve to a route;`,
            `  move "${link.scheme}" out of INTENT_DISCRIMINATORS or restore the explicit Intent.`,
          ].join("\n"),
        ];
      });

    expect(failures.join("\n\n")).toBe("");
  });
});

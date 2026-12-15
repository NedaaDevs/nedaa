import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { HiddenTab, OpeningTab } from "@/enums/app";
import {
  normalizeRoutePath,
  readRoutes,
  REPO_ROOT,
  resolvesToRoute,
} from "@/test-helpers/routeTree";
import { controlScreenHref } from "@/utils/controlScreen";

const read = (path: string) => readFileSync(join(REPO_ROOT, path), "utf8");

const INTENTS = read("ios/nedaa/NedaaControlIntents.swift");
const CONTROLS = read("ios/NedaaWidget/Widgets/Controls/NedaaControls.swift");
const BUNDLE = read("ios/NedaaWidget/NedaaWidgetBundle.swift");
const CATALOG = "ios/NedaaWidget/Assets.xcassets";

/** The route path of each NedaaScreen case. */
const screens = Object.fromEntries(
  [...INTENTS.matchAll(/case (\w+) = "([^"]*)"/g)].map(([, name, path]) => [name, path])
);

/** Each control's screen, name key and symbol. */
const controls = [
  ...CONTROLS.matchAll(
    /ScreenControl\(kind: "([^"]+)", screen: \.(\w+),\s*name: "([^"]+)", symbol: "([^"]+)"\)/g
  ),
].map(([, kind, screen, name, symbol]) => ({ kind, screen, name, symbol }));

/** A glyph source's parts, as the symbol script records them. */
const sourceParts = (file: string): string[] => {
  const text = read(file);
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
  if (file.endsWith(".svg")) {
    return [...text.matchAll(/<(path|circle)\b[^>]*>/g)].map(([tag, kind]) => {
      const data =
        kind === "path"
          ? attr(tag, "d")
          : [attr(tag, "cx"), attr(tag, "cy"), attr(tag, "r")].join(" ");
      const width = attr(tag, "stroke-width");
      const opacity = attr(tag, "stroke-opacity");
      const tone = opacity !== undefined && opacity !== "1" ? " translucent" : "";
      return `${kind} ${data}${width ? ` @${Number(width)}` : ""}${tone}`;
    });
  }
  return [...text.matchAll(/"(circle|path)",\s*\{([^}]*)\}/g)].map(([, kind, body]) => {
    const value = (key: string) => body.match(new RegExp(`${key}: "([^"]*)"`))?.[1];
    const data = kind === "path" ? value("d") : [value("cx"), value("cy"), value("r")].join(" ");
    return `${kind} ${data}`;
  });
};

describe("iOS Controls", () => {
  it("open screens through the app's own routes", () => {
    expect(screens).toEqual({
      qibla: HiddenTab.COMPASS,
      athkar: OpeningTab.ATHKAR,
      prayerTimes: "",
    });
  });

  it.each(Object.entries(screens))("%s resolves to a route file", (_, path) => {
    const routes = readRoutes();
    const href = controlScreenHref(path);
    expect(href).toBe(`/${path}`);
    expect(resolvesToRoute(routes, `/${path}`)).toBe(true);
  });

  it("the bare link resolves to the index route, which is Today", () => {
    const index = readRoutes().filter((route) => route.matcher.test(normalizeRoutePath("/")));
    expect(index.map((route) => route.name)).toEqual([`(tabs)/${OpeningTab.HOME}`]);
  });

  it("each control opens its own screen with its own name and symbol", () => {
    expect(controls.map(({ screen, name, symbol }) => [screen, name, symbol])).toEqual([
      ["qibla", "control_qibla", "control.qibla"],
      ["athkar", "control_athkar", "control.athkar"],
      ["prayerTimes", "control_prayer_times", "control.prayer-times"],
    ]);
    expect(new Set(controls.map((c) => c.kind)).size).toBe(controls.length);
  });

  it("names each control in English and Arabic", () => {
    const strings = JSON.parse(read("ios/Localizable.xcstrings")).strings;
    for (const { name } of controls) {
      for (const lang of ["en", "ar"]) {
        expect(strings[name]?.localizations?.[lang]?.stringUnit?.value).toBeTruthy();
      }
    }
  });

  it("adds the controls only on iOS 18 and later", () => {
    const declared = [
      ...CONTROLS.matchAll(/(@available\(iOS 18\.0, \*\)\n)?(private )?struct (\w+)/g),
    ];
    expect(declared.every(([, gate]) => gate)).toBe(true);
    const bundle17 = BUNDLE.slice(BUNDLE.indexOf("struct WidgetsBundle17"));
    const gate = bundle17.indexOf("#available(iOSApplicationExtension 18.0, *)");
    expect(gate).toBeGreaterThan(0);
    expect(bundle17.indexOf("QiblaControl()")).toBeGreaterThan(gate);
  });

  it.each(controls.map((c) => c.symbol))("%s matches the glyph it is drawn from", (symbol) => {
    const folder = join(CATALOG, `${symbol}.symbolset`);
    const svg = read(join(folder, `${symbol}.svg`));
    const source = svg.match(/<text id="source"[^>]*>([^<]+)</)?.[1] ?? "";
    expect(existsSync(join(REPO_ROOT, source))).toBe(true);
    const recorded = svg.match(/<text id="source-parts"[^>]*>([^<]+)</)?.[1].split(" | ");
    // A changed glyph: run scripts/widget-control-symbols.swift again.
    expect(recorded).toEqual(sourceParts(source));
    // Fixed direction: no symbol mirrors in right-to-left.
    expect(read(join(folder, "Contents.json"))).not.toContain("language-direction");
  });
});

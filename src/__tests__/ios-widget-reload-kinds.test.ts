import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

const WIDGETS_DIR = join(REPO_ROOT, "ios", "NedaaWidget", "Widgets");
const MODULE = readFileSync(
  join(REPO_ROOT, "modules", "expo-widget", "ios", "ExpoWidgetModule.swift"),
  "utf8"
);

const swiftFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? swiftFiles(join(dir, e.name))
      : e.name.endsWith(".swift")
        ? [join(dir, e.name)]
        : []
  );

const SOURCES = swiftFiles(WIDGETS_DIR).map((path) => readFileSync(path, "utf8"));
const BUNDLE = readFileSync(
  join(REPO_ROOT, "ios", "NedaaWidget", "NedaaWidgetBundle.swift"),
  "utf8"
);

// The widget types one bundle variant lists in its body.
const bundleTypes = (name: string): string[] => {
  const body =
    BUNDLE.match(
      new RegExp(`struct ${name}: WidgetBundle \\{[\\s\\S]*?some Widget \\{([\\s\\S]*?)\\n {4}\\}`)
    )?.[1] ?? "";
  return [...body.matchAll(/^\s*(\w+)\(\)/gm)].map((m) => m[1]);
};

type Widget = { type: string; kind?: string; provider?: string; source: string };

// A widget struct, its kind and provider, read up to the next struct.
const widgetOf = (type: string): Widget => {
  const start = new RegExp(`struct ${type}: Widget\\b`);
  const source = SOURCES.find((s) => start.test(s)) ?? "";
  const tail = source.slice(source.search(start));
  const own = tail.slice(
    0,
    tail.indexOf("\nstruct ", 1) > 0 ? tail.indexOf("\nstruct ", 1) : undefined
  );
  return {
    type,
    kind: own.match(/let kind: String = "(\w+)"/)?.[1],
    provider: own.match(/provider: (\w+)\(/)?.[1],
    source,
  };
};

const declaredTypes = SOURCES.flatMap((s) =>
  [...s.matchAll(/^struct (\w+): (?:Control)?Widget \{/gm)].map((m) => m[1])
);
const BUNDLE26 = bundleTypes("WidgetsBundle26");
const BUNDLE17 = bundleTypes("WidgetsBundle17");
const BUNDLE16 = bundleTypes("WidgetsBundle16");
// Only iOS 26.1 has AlarmKit, so only its bundle lists the AlarmKit countdown.
const ALARMKIT_ONLY = ["AlarmKitCountdownWidget"];

describe("widget bundles", () => {
  test("the iOS 17 bundle lists every widget but the AlarmKit ones", () => {
    const expected = declaredTypes.filter((t) => !ALARMKIT_ONLY.includes(t));
    expect([...BUNDLE17].sort()).toEqual([...expected].sort());
  });

  test("the iOS 26.1 bundle lists the iOS 17 widgets and the AlarmKit ones", () => {
    expect([...BUNDLE26].sort()).toEqual([...BUNDLE17, ...ALARMKIT_ONLY].sort());
  });

  test("the iOS 16 bundle lists only widgets the iOS 17 bundle lists", () => {
    expect(BUNDLE16.length).toBeGreaterThan(0);
    expect(BUNDLE16.filter((t) => !BUNDLE17.includes(t))).toEqual([]);
  });
});

// The widgets the bundles register, with their kinds and providers.
const REGISTERED = [...new Set([...BUNDLE26, ...BUNDLE17, ...BUNDLE16])].map(widgetOf);
const registeredKinds = (types: string[]): Set<string> =>
  new Set(types.map(widgetOf).flatMap((w) => (w.kind ? [w.kind] : [])));
const reloadList = (name: string): string[] => {
  const body = MODULE.match(new RegExp(`let ${name} = \\[([^\\]]*)\\]`))?.[1] ?? "";
  return [...body.matchAll(/"(\w+)"/g)].map((m) => m[1]);
};

// The app and the extension share no Swift constant. A kind off a list goes
// stale after a write; a kind no bundle registers reloads nothing.
describe.each([
  ["athkarWidgetKinds", "AthkarDataService"],
  ["qadaWidgetKinds", "QadaDataService"],
])("%s", (list, dataService) => {
  const listed = reloadList(list);

  test("names every widget that reads its data", () => {
    const readers = REGISTERED.filter((w) => w.kind && w.source.includes(dataService)).map(
      (w) => w.kind
    );
    expect(readers.length).toBeGreaterThan(0);
    expect([...listed].sort()).toEqual([...readers].sort());
  });

  test("names only kinds the iOS 17 and 26.1 bundles register", () => {
    for (const bundle of [BUNDLE17, BUNDLE26]) {
      const registered = registeredKinds(bundle);
      expect(listed.filter((k) => !registered.has(k))).toEqual([]);
    }
  });
});

// A widget shows prayer times when its provider reads them, directly or through
// the shared prayer timeline. Each kind is matched to the provider it names.
const PRAYER_READER = /PrayerDataService|PrayerEntries\.|WidgetDay\.read|RamadanTimeline\./;

const providerSource = (name: string): string =>
  SOURCES.find((s) => new RegExp(`struct ${name}\\b`).test(s)) ?? "";

const prayerReaders = REGISTERED.flatMap((w) =>
  w.kind && w.provider && PRAYER_READER.test(providerSource(w.provider)) ? [w.kind] : []
);

describe("prayerWidgetKinds", () => {
  const listed = reloadList("prayerWidgetKinds");

  test("names every widget whose provider reads prayer times", () => {
    expect(prayerReaders.length).toBeGreaterThan(0);
    expect([...listed].sort()).toEqual([...prayerReaders].sort());
  });

  test("names only kinds the iOS 17 and 26.1 bundles register", () => {
    for (const bundle of [BUNDLE17, BUNDLE26]) {
      const registered = registeredKinds(bundle);
      expect(listed.filter((k) => !registered.has(k))).toEqual([]);
    }
  });
});

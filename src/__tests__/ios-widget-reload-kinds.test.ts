import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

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

const WIDGETS = swiftFiles(WIDGETS_DIR).map((path) => {
  const source = readFileSync(path, "utf8");
  return {
    file: relative(REPO_ROOT, path),
    source,
    kinds: [...source.matchAll(/let kind: String = "(\w+)"/g)].map((m) => m[1]),
  };
});

const reloadList = (name: string): string[] => {
  const body = MODULE.match(new RegExp(`let ${name} = \\[([^\\]]*)\\]`))?.[1] ?? "";
  return [...body.matchAll(/"(\w+)"/g)].map((m) => m[1]);
};

// The app module and the widget extension are separate targets and cannot share one
// Swift constant. A kind missing from a reload list leaves that widget stale after a
// write; a kind no widget declares reloads nothing.
describe.each([
  ["athkarWidgetKinds", "AthkarDataService"],
  ["qadaWidgetKinds", "QadaDataService"],
])("%s", (list, dataService) => {
  const listed = reloadList(list);

  test("names every widget that reads its data", () => {
    const readers = WIDGETS.filter((w) => w.source.includes(dataService)).flatMap((w) => w.kinds);
    expect(readers.length).toBeGreaterThan(0);
    expect([...listed].sort()).toEqual([...readers].sort());
  });

  test("names only kinds a widget declares", () => {
    const declared = new Set(WIDGETS.flatMap((w) => w.kinds));
    expect(listed.filter((k) => !declared.has(k))).toEqual([]);
  });
});

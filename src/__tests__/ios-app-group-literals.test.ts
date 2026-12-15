import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { appGroupId } from "@/constants/App";
import { REPO_ROOT } from "@/test-helpers/routeTree";

const read = (...path: string[]) => readFileSync(join(REPO_ROOT, ...path), "utf8");

const MODULE = read("modules", "expo-widget", "ios", "ExpoWidgetModule.swift");
const WIDGET = join("ios", "NedaaWidget", "Services");

const swiftFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? swiftFiles(join(dir, e.name))
      : e.name.endsWith(".swift")
        ? [join(dir, e.name)]
        : []
  );

// The value of one Swift string constant, by name.
const swiftConstant = (source: string, name: string): string | undefined =>
  source.match(new RegExp(`let ${name} = "([^"]+)"`))?.[1];

// The app module and the widget extension build in separate targets, so each
// keeps its own literal; these pin the copies to each other.
describe("Literals the app and the widget extension share", () => {
  const widgetGroup = swiftConstant(read(WIDGET, "AppGroup.swift"), "id");

  it("name one App Group everywhere", () => {
    expect(widgetGroup).toBe(appGroupId);
    expect(swiftConstant(MODULE, "appGroupId")).toBe(appGroupId);
    for (const file of ["AlarmDatabase.swift", "PersistentLog.swift"]) {
      expect(swiftConstant(read("modules", "expo-alarm", "ios", file), "appGroupId")).toBe(
        appGroupId
      );
    }
    for (const file of [
      ["ios", "nedaa", "nedaa.entitlements"],
      ["ios", "NedaaWidgetExtension.entitlements"],
    ]) {
      expect(read(...file)).toContain(`<string>${appGroupId}</string>`);
    }
  });

  it("use one key for the Qada widget's recorded day", () => {
    const widgetKey = swiftConstant(
      read(WIDGET, "Database", "QadaRecordService.swift"),
      "recordedKey"
    );
    expect(widgetKey).toBe("qadaWidgetRecordedDay");
    expect(swiftConstant(MODULE, "qadaRecordedDayKey")).toBe(widgetKey);
    expect(MODULE).toMatch(
      /Function\("reloadQadaWidgets"\)\s*\{\s*UserDefaults\(suiteName: appGroupId\)\?\.removeObject\(forKey: qadaRecordedDayKey\)/
    );
  });

  it("use one file name for the widget heartbeat", () => {
    const widgetFile = swiftConstant(read(WIDGET, "WidgetHeartbeat.swift"), "fileName");
    expect(widgetFile).toBeDefined();
    expect(swiftConstant(MODULE, "heartbeatFileName")).toBe(widgetFile);
  });

  it("leave the widget extension one App Group literal, in AppGroup.swift", () => {
    const holders = swiftFiles(join(REPO_ROOT, "ios", "NedaaWidget")).filter((path) =>
      readFileSync(path, "utf8").includes(appGroupId)
    );
    expect(holders).toEqual([join(REPO_ROOT, WIDGET, "AppGroup.swift")]);
  });
});

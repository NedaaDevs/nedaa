import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// The widget extension has no test target. These checks build its pure Swift files with
// swiftc and run them on the Mac; elsewhere, without Xcode, they are skipped.
const hasSwift = (() => {
  if (process.platform !== "darwin") return false;
  try {
    execFileSync("xcrun", ["--find", "swiftc"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const SOURCES = [
  "ios/NedaaWidget/Services/AppGroup.swift",
  "ios/NedaaWidget/Services/AthkarPeriods.swift",
  "ios/NedaaWidget/Services/RamadanCalendar.swift",
  "ios/NedaaWidget/Services/Database/RamadanDataService.swift",
  "ios/NedaaWidget/Services/PrayerTimelineUtils.swift",
  "ios/NedaaWidget/Services/Database/ImportantDaysDataService.swift",
  "ios/NedaaWidget/Services/Database/DatabaseService.swift",
  "ios/NedaaWidget/Services/Logger.swift",
  "ios/NedaaWidget/Models/Types.swift",
  "ios/NedaaWidget/Styles/WidgetDesignTokens.swift",
  "ios/NedaaWidget/Styles/WidgetPhase.swift",
  "ios/NedaaWidget/Styles/WidgetFigure.swift",
  "ios/NedaaWidget/Styles/WidgetLitFill.swift",
  "ios/NedaaWidgetChecks/main.swift",
];

const DAY_KEY_SOURCES = [
  "ios/NedaaWidget/Services/AppGroup.swift",
  "ios/NedaaWidget/Models/Types.swift",
  "ios/NedaaWidget/Services/Database/DatabaseService.swift",
  "ios/NedaaWidget/Services/Logger.swift",
  "ios/NedaaWidgetChecks/DayKeys/main.swift",
];

const QADA_RECORD_SOURCES = [
  "ios/NedaaWidget/Services/Database/QadaRecordRule.swift",
  "ios/NedaaWidgetChecks/QadaRecord/main.swift",
];

const HIJRI_MONTH_SOURCES = [
  "ios/NedaaWidget/Services/AppGroup.swift",
  "ios/NedaaWidget/Models/Types.swift",
  "ios/NedaaWidget/Services/WidgetClock.swift",
  "ios/NedaaWidgetChecks/HijriMonths/main.swift",
];

const PLACE_TURN_SOURCES = [
  "ios/NedaaWidget/Services/AppGroup.swift",
  "ios/NedaaWidget/Models/Types.swift",
  "ios/NedaaWidget/Services/Database/DatabaseService.swift",
  "ios/NedaaWidget/Services/Logger.swift",
  "ios/NedaaWidget/Services/WidgetClock.swift",
  "ios/NedaaWidget/Widgets/PrayerTimes/WidgetPlaceTurn.swift",
  "ios/NedaaWidgetChecks/PlaceTurn/main.swift",
];

(hasSwift ? describe : describe.skip)("widget Swift checks", () => {
  // The same table the JS rule passes in qadaRecordRule.test.ts.
  test("the widget records and undoes a Qada day as the app does", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-qada-record-"));
    const binary = join(dir, "qada-record");
    try {
      execFileSync(
        "xcrun",
        ["swiftc", "-o", binary, ...QADA_RECORD_SOURCES.map((s) => join(REPO_ROOT, s))],
        { stdio: "pipe", timeout: 150_000 }
      );
      const table = join(REPO_ROOT, "src/services/__tests__/fixtures/qada-record-cases.json");
      const { cases } = JSON.parse(readFileSync(table, "utf8")) as { cases: unknown[] };
      const out = execFileSync(binary, [table], { encoding: "utf8", timeout: 20_000 });
      expect(out).toContain(`ran ${cases.length} cases`);
      expect(out).toContain("all passed");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);

  test("English Hijri months are the app's names, other languages keep the system's", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-hijri-months-"));
    const binary = join(dir, "hijri-months");
    try {
      execFileSync(
        "xcrun",
        ["swiftc", "-o", binary, ...HIJRI_MONTH_SOURCES.map((s) => join(REPO_ROOT, s))],
        { stdio: "pipe", timeout: 150_000 }
      );
      const strings = join(REPO_ROOT, "src/localization/locales/en.json");
      expect(execFileSync(binary, [strings], { encoding: "utf8", timeout: 20_000 })).toContain(
        "all passed"
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);

  test("another place shows by the user's clock, and for an hour", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-place-turn-"));
    const binary = join(dir, "place-turn");
    try {
      execFileSync(
        "xcrun",
        ["swiftc", "-o", binary, ...PLACE_TURN_SOURCES.map((s) => join(REPO_ROOT, s))],
        { stdio: "pipe", timeout: 150_000 }
      );
      expect(execFileSync(binary, [], { encoding: "utf8", timeout: 20_000 })).toContain(
        "all passed"
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);

  test("the Ramadan and sky-phase rules hold", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-checks-"));
    const binary = join(dir, "checks");
    try {
      execFileSync("xcrun", ["swiftc", "-o", binary, ...SOURCES.map((s) => join(REPO_ROOT, s))], {
        stdio: "pipe",
        timeout: 150_000,
      });
      const table = join(REPO_ROOT, "src/utils/__tests__/fixtures/phaseCases.json");
      const periods = join(REPO_ROOT, "src/utils/__tests__/fixtures/athkar-widget-periods.json");
      expect(
        execFileSync(binary, [table, periods], { encoding: "utf8", timeout: 20_000 })
      ).toContain("all passed");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);

  // The phone's calendar must not reach the day keys or the stored times.
  test.each([
    ["ar_SA", "islamic-umalqura"],
    ["th_TH@calendar=buddhist", "buddhist"],
    ["en_US", "gregorian"],
  ])(
    "day keys hold under %s",
    (locale, calendar) => {
      const dir = mkdtempSync(join(tmpdir(), "widget-day-keys-"));
      const binary = join(dir, "day-keys");
      try {
        execFileSync(
          "xcrun",
          ["swiftc", "-o", binary, ...DAY_KEY_SOURCES.map((s) => join(REPO_ROOT, s))],
          {
            stdio: "pipe",
            timeout: 150_000,
          }
        );
        const out = execFileSync(binary, [calendar, "-AppleLocale", locale], {
          encoding: "utf8",
          timeout: 20_000,
        });
        expect(out).toContain("all passed");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    180_000
  );
});

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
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
  "ios/NedaaWidget/Services/RamadanCalendar.swift",
  "ios/NedaaWidget/Services/Database/RamadanDataService.swift",
  "ios/NedaaWidgetChecks/main.swift",
];

(hasSwift ? describe : describe.skip)("widget Swift checks", () => {
  test("the Ramadan rules hold", () => {
    const dir = mkdtempSync(join(tmpdir(), "widget-checks-"));
    const binary = join(dir, "checks");
    try {
      execFileSync("xcrun", ["swiftc", "-o", binary, ...SOURCES.map((s) => join(REPO_ROOT, s))], {
        stdio: "pipe",
        timeout: 150_000,
      });
      expect(execFileSync(binary, { encoding: "utf8", timeout: 20_000 })).toContain("all passed");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});

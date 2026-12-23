import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// The iOS app has no test target, so swiftc builds the check on a Mac.
const hasSwift = (() => {
  if (process.platform !== "darwin") return false;
  try {
    execFileSync("xcrun", ["--find", "swiftc"], { stdio: "ignore" });
    execFileSync("xcrun", ["--find", "xcstringstool"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const SOURCES = [
  "ios/NedaaWidget/Services/AppGroup.swift",
  "ios/NedaaWidget/Models/Types.swift",
  "ios/NedaaWidget/Services/WidgetClock.swift",
  "ios/nedaa/Siri/SiriPrayerAnswer.swift",
  "ios/NedaaWidgetChecks/SiriAnswer/main.swift",
];

const read = (path: string) => readFileSync(join(REPO_ROOT, path), "utf8");

const APP_NAME = "${applicationName}";
const MAX_SHORTCUTS = 10;

/** Each shortcut's phrases, written as the string table keys them. */
const swiftPhrases = () =>
  [...read("ios/nedaa/Siri/NedaaShortcuts.swift").matchAll(/phrases: \[([^\]]*)\]/g)].map((block) =>
    [...block[1].matchAll(/"(.*)",/g)].map((phrase) =>
      phrase[1].replace("\\(.applicationName)", APP_NAME).replace(/\\\(\\\.\$(\w+)\)/, "$${$1}")
    )
  );

const variables = (phrase: string) => (phrase.match(/\$\{\w+\}/g) ?? []).sort();

// Siri drops a phrase that does not carry the app's name.
describe("App Shortcut phrases", () => {
  const shortcuts = swiftPhrases();
  const arabic = [
    ...read("ios/nedaa/Siri/ar.lproj/AppShortcuts.strings").matchAll(/^"(.*)" = "(.*)";$/gm),
  ].map(([, phrase, translation]) => ({ phrase, translation }));

  test("the provider stays inside Apple's limit and names the app in every phrase", () => {
    expect(shortcuts.length).toBeGreaterThan(0);
    expect(shortcuts.length).toBeLessThanOrEqual(MAX_SHORTCUTS);
    for (const phrase of shortcuts.flat()) expect(phrase).toContain(APP_NAME);
  });

  test("every phrase has its own Arabic, with the same variables", () => {
    expect(arabic.map(({ phrase }) => phrase)).toEqual(shortcuts.flat());
    expect(new Set(arabic.map(({ translation }) => translation)).size).toBe(arabic.length);
    for (const { phrase, translation } of arabic) {
      expect(variables(translation)).toEqual(variables(phrase));
    }
  });
});

(hasSwift ? describe : describe.skip)("Siri Swift checks", () => {
  test("Siri answers from the stored days, or says there is no time", () => {
    const dir = mkdtempSync(join(tmpdir(), "siri-answer-"));
    const binary = join(dir, "siri-answer");
    try {
      execFileSync(
        "xcrun",
        [
          "xcstringstool",
          "compile",
          join(REPO_ROOT, "ios/Localizable.xcstrings"),
          "--output-directory",
          dir,
        ],
        { stdio: "pipe", timeout: 60_000 }
      );
      execFileSync("xcrun", ["swiftc", "-o", binary, ...SOURCES.map((s) => join(REPO_ROOT, s))], {
        stdio: "pipe",
        timeout: 150_000,
      });
      expect(execFileSync(binary, [dir], { encoding: "utf8", timeout: 20_000 })).toContain(
        "all passed"
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 240_000);
});

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// A Wi-Fi-only surah handed to the iOS system must not continue on mobile data.
// The expo-file-system patch carries allowsCellularAccess from JS to iOS.

const PACKAGE = join(REPO_ROOT, "node_modules", "expo-file-system");
const read = (file: string) => readFileSync(join(PACKAGE, file), "utf8");
const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
/** The text from `opening` up to `closing`, or "" when `opening` is missing. */
const between = (text: string, opening: string, closing: string) => {
  const start = text.indexOf(opening);
  return start < 0 ? "" : text.slice(start, text.indexOf(closing, start));
};

const PASSES_OPTION = /allowsCellularAccess:\s*this\._options\?\.allowsCellularAccess/;

describe("the expo-file-system cellular patch", () => {
  // Each native call copies its options one by one.
  it.each(["build/NetworkTasks.js", "src/NetworkTasks.ts"])(
    "passes the option to start and resume in %s",
    (file) => {
      const js = read(file);
      expect(between(js, "this._nativeTask.start(this._url, this._destination", "})")).toMatch(
        PASSES_OPTION
      );
      expect(between(js, "this._nativeTask.resume(", "})")).toMatch(PASSES_OPTION);
    }
  );

  it("types the option", () => {
    expect(read("build/NetworkTasks.types.d.ts")).toMatch(/allowsCellularAccess\?:\s*boolean;/);
  });

  describe("on iOS", () => {
    const swift = read("ios/FileSystemDownloadTask.swift");
    const handler = read("ios/Legacy/FileSystemBackgroundSessionHandler.swift");

    it("reads the option, allowing cellular by default", () => {
      expect(swift).toMatch(/@Field var allowsCellularAccess: Bool = true/);
    });

    it("forbids cellular in both session configurations", () => {
      expect(count(swift, /configuration\.allowsCellularAccess = allowsCellularAccess/g)).toBe(2);
    });

    it("makes each session without cellular from a config that forbids it", () => {
      expect(swift).toMatch(
        /foregroundNoCellularSession = createForegroundSession\(allowsCellularAccess: false\)/
      );
      expect(swift).toMatch(
        /backgroundNoCellularSession = createBackgroundSession\(allowsCellularAccess: false\)/
      );
    });

    it("runs a task without cellular in the sessions that forbid it", () => {
      expect(swift).toMatch(
        /allowsCellularAccess \? backgroundSession : backgroundNoCellularSession/
      );
      expect(
        count(swift, /allowsCellularAccess \? foregroundSession : foregroundNoCellularSession/g)
      ).toBe(2);
    });

    // A resume with no rule keeps the one its task started with.
    it.each([
      ["start", "func start(", /allowsCellularAccess = options\?\.allowsCellularAccess \?\? true/],
      [
        "resume",
        "func resume(",
        /allowsCellularAccess = options\?\.allowsCellularAccess \?\? allowsCellularAccess/,
      ],
    ])("picks the session by the rule in %s", (_name, opening, readsRule) => {
      const body = between(swift, opening, "\n  }\n");
      expect(body).toMatch(readsRule);
      expect(body).toMatch(
        /session\(\s*for: sessionType,\s*allowsCellularAccess: allowsCellularAccess/
      );
    });

    // Resume data keeps the request, so its flag would outlive a change of rule.
    it("leaves the request's own flag alone", () => {
      expect(swift).not.toMatch(/request\.allowsCellularAccess/);
    });

    it("gives the background session without cellular its own identifier", () => {
      expect(swift).toMatch(/"\\\(backgroundSessionIdentifier\)\.no-cellular"/);
      expect(swift).toMatch(
        /withIdentifier: allowsCellularAccess\s*\?\s*Self\.backgroundSessionIdentifier\s*:\s*Self\.noCellularBackgroundSessionIdentifier/
      );
    });

    // Every task in the session shares the timeout; a shorter one would drop
    // the bytes of a transfer held off Wi-Fi while the app is suspended.
    it("keeps the default resource timeout", () => {
      expect(swift).not.toMatch(/timeoutIntervalForResource/);
    });

    it("recreates the background session a system event names", () => {
      expect(handler).toMatch(/reconnectBackgroundSession\(identifier: identifier\)/);
      expect(swift).toMatch(
        /identifier == Self\.backgroundSessionIdentifier \{\s*_ = backgroundSession\s*\}/
      );
      expect(swift).toMatch(
        /identifier == Self\.noCellularBackgroundSessionIdentifier \{\s*_ = backgroundNoCellularSession\s*\}/
      );
    });

    it("keys tasks of the two foreground sessions apart", () => {
      expect(swift).toMatch(/session\.configuration\.identifier \?\? session\.sessionDescription/);
      expect(swift).toMatch(
        /if !allowsCellularAccess \{\s*session\.sessionDescription = noCellularSessionDescription\s*\}/
      );
    });
  });
});

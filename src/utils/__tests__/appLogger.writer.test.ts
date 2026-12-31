import { Platform } from "react-native";

import { LAUNCH_KIND, LOG_EVENT } from "@/constants/LogEvents";
import { PlatformType } from "@/enums/app";
import { parseSessions } from "@/utils/logBundle";

// The logger's view of the disk: one text per file, plus how each write was asked for.
const mockFiles = new Map<string, string>();
const mockWrites: { file: string; text: string; appended: boolean }[] = [];
// tearNextWrite > 0: the next write leaves that many characters of its text, then throws.
const mockReadWidget = jest.fn<Promise<string>, [unknown]>();
const mockDisk = { failNextWrite: false, tearNextWrite: 0 };

jest.mock("expo-file-system", () => {
  const { appGroupId } = jest.requireActual<typeof import("@/constants/App")>("@/constants/App");
  class Directory {
    exists = true;
    create = () => undefined;
    list = () =>
      [...mockFiles.keys()]
        .filter((name) => name.endsWith(".log"))
        .map((name) => new File("logs", name));
  }
  class File {
    name: string;
    dir: unknown;
    constructor(dir: unknown, name: string) {
      this.dir = dir;
      this.name = name;
    }
    get exists() {
      return this.name === "widget-diagnostics.log" || mockFiles.has(this.name);
    }
    create = () => mockFiles.set(this.name, "");
    text = () => mockReadWidget(this.dir);
    textSync = () => mockFiles.get(this.name) ?? "";
    writeSync = (text: string, options?: { append?: boolean }) => {
      const appended = options?.append === true;
      mockWrites.push({ file: this.name, text, appended });
      if (mockDisk.tearNextWrite > 0) {
        const kept = text.slice(0, mockDisk.tearNextWrite);
        mockDisk.tearNextWrite = 0;
        mockFiles.set(this.name, (mockFiles.get(this.name) ?? "") + kept);
        throw new Error("killed mid-write");
      }
      if (mockDisk.failNextWrite) {
        mockDisk.failNextWrite = false;
        throw new Error("disk full");
      }
      mockFiles.set(this.name, appended ? (mockFiles.get(this.name) ?? "") + text : text);
    };
    delete = () => mockFiles.delete(this.name);
  }
  return {
    File,
    Directory,
    Paths: { document: "doc", cache: "cache", appleSharedContainers: { [appGroupId]: "group" } },
  };
});

jest.mock("expo-application", () => ({
  nativeApplicationVersion: "3.0.0",
  nativeBuildVersion: "512",
}));
jest.mock("expo-device", () => ({ osVersion: "26.1", brand: "Apple", modelName: "iPhone 17" }));

type LoggerModule = typeof import("@/utils/appLogger");

// A fresh logger for each test: the registry, the folder handle and the flush timer live
// at module scope, so one module shared by tests would carry state between them.
const withLogger = (run: (logger: LoggerModule) => void | Promise<void>): Promise<void> =>
  jest.isolateModulesAsync(async () => {
    await run(jest.requireActual<LoggerModule>("@/utils/appLogger"));
  });

// The clock is fixed, so every entry a test writes carries this moment.
const NOW = new Date(2026, 11, 17, 10, 0, 0, 123);
const STAMP = "2026-12-17 10:00:00.123";
const MARKER = `=== session 2026-12-17 10:00 · v3.0.0 (512) · ${Platform.OS} 26.1 ===`;

// What an earlier build left in a file: time-only lines under a marker without an OS.
const EARLIER =
  `=== session 2026-12-10 09:00 · v2.9.0 (400) ===\n` +
  `09:00:01.000 [INFO] Test: written by the earlier build\n` +
  `09:00:02.000 [ERROR] Test: failed by the earlier build\n`;

// A session old enough for the 30-day limit to drop it.
const STALE =
  `=== session 2026-11-01 09:00 · v2.9.0 (400) ===\n` + `09:00:01.000 [INFO] Test: stale\n`;
// A session one day before the clock above.
const RECENT =
  `=== session 2026-12-16 09:00 · v3.0.0 (512) · ${Platform.OS} 26.1 ===\n` +
  `2026-12-16 09:00:01.000 [INFO] Test: recent\n`;

const writesTo = (file: string) => mockWrites.filter((write) => write.file === file);

describe("the log writer", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    mockFiles.clear();
    mockWrites.length = 0;
    mockDisk.failNextWrite = false;
    mockDisk.tearNextWrite = 0;
    // A development build echoes each entry to the console.
    jest.spyOn(console, "info").mockImplementation(() => undefined);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe("entries written on the call", () => {
    test("an ERROR is in the file as soon as it is logged, with no timer run", async () => {
      await withLogger(({ AppLogger }) => {
        AppLogger.create("error-at-once").e(
          "Test",
          "it broke",
          new Error("boom at file:///private/audio.m4a")
        );
      });

      expect(mockFiles.get("error-at-once.log")).toContain(
        `${STAMP} [ERROR] Test: it broke: error.type=Error error.message="boom at <url>"\n`
      );
    });

    test("plain levels tolerate a failing development console", async () => {
      await withLogger(({ AppLogger }) => {
        const log = AppLogger.create("console-failure");
        const fail = () => {
          throw new Error("console unavailable");
        };
        jest.spyOn(console, "debug").mockImplementation(fail);
        jest.spyOn(console, "info").mockImplementation(fail);
        jest.spyOn(console, "warn").mockImplementation(fail);
        jest.spyOn(console, "error").mockImplementation(fail);

        expect(() => log.d("Test", "debug")).not.toThrow();
        expect(() => log.i("Test", "info")).not.toThrow();
        expect(() => log.w("Test", "warn")).not.toThrow();
        expect(() => log.e("Test", "error")).not.toThrow();
      });
    });

    test("a WARN is in the file as soon as it is logged", async () => {
      await withLogger(({ AppLogger }) => {
        AppLogger.create("warn-at-once").w("Test", "recovered");
      });

      expect(mockFiles.get("warn-at-once.log")).toContain(`${STAMP} [WARN] Test: recovered\n`);
    });

    test("an INFO line still waits for its flush", async () => {
      await withLogger(({ AppLogger }) => {
        AppLogger.create("info-waits").i("Test", "first");
      });

      expect(mockFiles.has("info-waits.log")).toBe(false);
    });

    test("the lines logged before an ERROR are written with it, in order", async () => {
      await withLogger(({ AppLogger }) => {
        const log = AppLogger.create("error-order");
        log.i("Test", "first");
        log.i("Test", "second");
        log.e("Test", "third");
      });

      expect(mockFiles.get("error-order.log")).toContain(
        `${STAMP} [INFO] Test: first\n${STAMP} [INFO] Test: second\n${STAMP} [ERROR] Test: third\n`
      );
    });

    test("an entry whose write fails on the call stays pending and lands on the next flush", async () => {
      mockDisk.failNextWrite = true;

      await withLogger(({ AppLogger }) => {
        const log = AppLogger.create("error-retry");
        log.e("Test", "kept");

        // The write was asked for on the call, and it did not land.
        expect(writesTo("error-retry.log")).toHaveLength(1);
        expect(mockFiles.has("error-retry.log")).toBe(false);
        expect(log.hasPending()).toBe(true);

        AppLogger.flushAll();
      });

      expect(mockFiles.get("error-retry.log")).toBe(`${MARKER}\n${STAMP} [ERROR] Test: kept\n`);
    });
  });

  describe("entries added to the file", () => {
    test("new lines follow the text already in the file, which is never written again", async () => {
      mockFiles.set("append.log", EARLIER);

      await withLogger(({ AppLogger }) => {
        const log = AppLogger.create("append");
        log.i("Test", "first");
        AppLogger.flushAll();
        log.e("Test", "second");
      });

      expect(mockFiles.get("append.log")).toBe(
        `${EARLIER}\n${MARKER}\n${STAMP} [INFO] Test: first\n${STAMP} [ERROR] Test: second\n`
      );
      // Every write added to the file, and none of them carried the text that was there.
      expect(writesTo("append.log").map((write) => write.appended)).toEqual([true, true]);
      expect(
        writesTo("append.log")
          .map((write) => write.text)
          .join("")
      ).not.toContain("earlier build");
    });

    test("a log read back holds the earlier lines and the new ones", async () => {
      mockFiles.set("read-back.log", EARLIER);

      await withLogger(async ({ AppLogger }) => {
        const log = AppLogger.create("read-back");
        log.i("Test", "first");

        expect(await log.getLogText()).toBe(`${EARLIER}\n${MARKER}\n${STAMP} [INFO] Test: first\n`);
      });
    });
  });

  describe("what a marker and a line carry", () => {
    test("a session opens with a marker naming the build and the OS version", async () => {
      await withLogger(({ AppLogger }) => {
        AppLogger.create("marker").i("Test", "first");
        AppLogger.flushAll();
      });

      expect(mockFiles.get("marker.log")).toBe(`${MARKER}\n${STAMP} [INFO] Test: first\n`);
    });

    test("every entry starts with its date", async () => {
      await withLogger(({ AppLogger }) => {
        const log = AppLogger.create("dated");
        log.i("Test", "first");
        log.w("Test", "second");
        log.e("Test", "third");
        AppLogger.flushAll();
      });

      expect(mockFiles.get("dated.log")).toBe(
        `${MARKER}\n` +
          `${STAMP} [INFO] Test: first\n` +
          `${STAMP} [WARN] Test: second\n` +
          `${STAMP} [ERROR] Test: third\n`
      );
    });

    test("a write that fails does not use up the session marker", async () => {
      mockDisk.failNextWrite = true;

      await withLogger(({ AppLogger }) => {
        AppLogger.create("marker-retry").i("Test", "kept");
        AppLogger.flushAll();
        expect(mockFiles.get("marker-retry.log") ?? "").toBe("");

        AppLogger.flushAll();
      });

      expect(mockFiles.get("marker-retry.log")).toBe(`${MARKER}\n${STAMP} [INFO] Test: kept\n`);
    });
  });

  describe("a file whose last line is cut", () => {
    // The text from a session's marker to the next marker, or to the end of the file.
    const sessionTexts = (text: string): string[] => {
      const spans = parseSessions(text);
      return spans.map((span, i) => text.slice(span.markerStart, spans[i + 1]?.markerStart));
    };

    test("the next session's marker starts its own line and owns that session's lines", async () => {
      mockFiles.set("torn-end.log", `${EARLIER}09:00:03.000 [INFO] Test: cut mid-li`);

      await withLogger(({ AppLogger }) => {
        AppLogger.create("torn-end").e("Test", "after the cut");
      });

      const sessions = sessionTexts(mockFiles.get("torn-end.log") ?? "");
      expect(sessions).toHaveLength(2);
      expect(sessions[1]).toBe(`${MARKER}\n${STAMP} [ERROR] Test: after the cut\n`);
      expect(sessions[0]).not.toContain("after the cut");
    });

    test("a retry after a write that left part of its chunk starts on a fresh line", async () => {
      mockDisk.tearNextWrite = 10;

      await withLogger(({ AppLogger }) => {
        const log = AppLogger.create("torn-write");
        log.e("Test", "kept");
        expect(log.hasPending()).toBe(true);

        AppLogger.flushAll();
      });

      const sessions = sessionTexts(mockFiles.get("torn-write.log") ?? "");
      expect(sessions).toEqual([`${MARKER}\n${STAMP} [ERROR] Test: kept\n`]);
    });

    test("a file that ends cleanly gains at most one blank line before the marker", async () => {
      mockFiles.set("clean-end.log", EARLIER);

      await withLogger(({ AppLogger }) => {
        const log = AppLogger.create("clean-end");
        log.i("Test", "first");
        AppLogger.flushAll();
        log.e("Test", "second");

        const fresh = AppLogger.create("fresh");
        fresh.i("Test", "first");
        AppLogger.flushAll();
        fresh.e("Test", "second");
      });

      const lines = `${STAMP} [INFO] Test: first\n${STAMP} [ERROR] Test: second\n`;
      expect(mockFiles.get("clean-end.log")).toBe(`${EARLIER}\n${MARKER}\n${lines}`);
      expect(mockFiles.get("fresh.log")).toBe(`${MARKER}\n${lines}`);
      expect(sessionTexts(mockFiles.get("clean-end.log") ?? "")).toHaveLength(2);
      expect(sessionTexts(mockFiles.get("fresh.log") ?? "")).toEqual([`${MARKER}\n${lines}`]);
    });
  });

  describe("pruning", () => {
    test("leaves a file that lost nothing untouched", async () => {
      mockFiles.set("prune-kept.log", EARLIER + RECENT);

      await withLogger(({ AppLogger }) => {
        AppLogger.prune();
      });

      expect(mockFiles.get("prune-kept.log")).toBe(EARLIER + RECENT);
      expect(writesTo("prune-kept.log")).toEqual([]);
    });

    test("leaves a file the writer started untouched", async () => {
      await withLogger(({ AppLogger }) => {
        AppLogger.create("prune-own").e("Test", "kept");
        mockWrites.length = 0;

        AppLogger.prune();
      });

      expect(mockFiles.get("prune-own.log")).toBe(`${MARKER}\n${STAMP} [ERROR] Test: kept\n`);
      expect(writesTo("prune-own.log")).toEqual([]);
    });

    test("writes a file with only what it keeps, once something is stale", async () => {
      mockFiles.set("prune-drop.log", STALE + RECENT);

      await withLogger(({ AppLogger }) => {
        AppLogger.prune();
      });

      expect(mockFiles.get("prune-drop.log")).toBe(RECENT);
      expect(writesTo("prune-drop.log")).toEqual([
        { file: "prune-drop.log", text: RECENT, appended: false },
      ]);
    });
  });

  describe("a named event", () => {
    test("names itself once on the dev console", async () => {
      await withLogger(({ AppLogger }) => {
        AppLogger.event(LOG_EVENT.LAUNCH_STARTED, { kind: LAUNCH_KIND.FOREGROUND, pid: 4242 });
      });

      expect(console.info).toHaveBeenCalledWith("[launch.started]", "kind=foreground pid=4242");
    });
  });

  describe("reading a file that holds both line shapes", () => {
    const NEW =
      `=== session 2026-12-16 09:00 · v3.0.0 (512) · ${Platform.OS} 26.1 ===\n` +
      `2026-12-16 09:00:01.000 [INFO] Test: started\n` +
      `2026-12-16 09:00:02.000 [WARN] Test: recovered\n`;

    test("the summary lists the issue lines of both shapes", async () => {
      mockFiles.set("mixed.log", EARLIER + NEW);

      await withLogger(async ({ AppLogger }) => {
        const summary = await AppLogger.buildSummary({ domains: ["mixed"] });

        expect(summary).toContain("mixed: 09:00:02.000 [ERROR] Test: failed by the earlier build");
        expect(summary).toContain("mixed: 2026-12-16 09:00:02.000 [WARN] Test: recovered");
        expect(summary).not.toContain("Test: started");
        expect(summary).not.toContain("Test: written by the earlier build");
      });
    });
  });
});

describe("the widget report section", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockReadWidget.mockReset();
  });

  it.each([
    [PlatformType.IOS, "group", '1797555600000 [ERROR] widgets.database message="open failed"'],
    [
      PlatformType.ANDROID,
      "doc",
      "1797555600000 [INFO] widgets.edge_scheduled durationMs=123 wake=true",
    ],
  ] as const)("includes the %s widget rows in full reports", async (os, directory, row) => {
    mockReadWidget.mockResolvedValue(row + "\n");
    await withLogger(async ({ AppLogger }) => {
      const { Platform } = jest.requireActual<typeof import("react-native")>("react-native");
      jest.replaceProperty(Platform, "OS", os);
      const report = await AppLogger.buildReport({ domains: [] });
      expect(report).not.toContain("====== WIDGETS ======");
      const full = await AppLogger.buildReport();
      expect(full).toContain(`====== WIDGETS ======\n${row}`);
      expect(mockReadWidget).toHaveBeenCalledWith(directory);
    });
  });

  it("adds native rows to the existing JS widget section", async () => {
    const native = '1797555600000 [ERROR] widgets.database message="open failed"';
    mockReadWidget.mockResolvedValue(native);
    mockFiles.set("widgets.log", RECENT);
    try {
      await withLogger(async ({ AppLogger }) => {
        const report = await AppLogger.buildReport();
        expect(report.match(/====== WIDGETS ======/g)).toHaveLength(1);
        expect(report).toContain(`${RECENT.trimEnd()}\n\n${native}`);
      });
    } finally {
      mockFiles.delete("widgets.log");
    }
  });

  it("keeps a failed widget read and its private error out of the report", async () => {
    const privatePath = "/private/widget/path";
    mockReadWidget.mockRejectedValue(new Error(privatePath));
    await withLogger(async ({ AppLogger }) => {
      const report = await AppLogger.buildReport();
      expect(report).toContain("====== WIDGETS ======\n(unavailable)");
      expect(report).not.toContain(privatePath);
    });
  });
});

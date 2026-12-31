import { NativeDiagnosticKind } from "../../../modules/expo-diagnostics/src/ExpoDiagnostics.types";

import { LOG_AREA } from "@/constants/LogEvents";

const mockCreate = jest.fn();
const mockDrain = jest.fn();
const mockAck = jest.fn();
const mockError = jest.fn();
const mockWarn = jest.fn();
const mockInfo = jest.fn();
const mockSentinel = jest.fn();
const mockFlush = jest.fn();
const mockPending = jest.fn();

jest.mock("../../../modules/expo-diagnostics/src", () => ({
  ExpoDiagnosticsModule: {
    drain: () => mockDrain(),
    ack: (tokens: string[]) => mockAck(tokens),
  },
  ...jest.requireActual("../../../modules/expo-diagnostics/src/ExpoDiagnostics.types"),
}));

// Lazy wrappers: `nativeDiagnostics` captures `log`/`writeNativePendingReport` at module-load,
// which runs (via import hoisting) before the mock fns above are assigned. Delegating keeps the
// binding to the real jest.fn resolved at call-time.
// Renamed areas, so a logger opened by a literal name is told apart.
jest.mock("@/constants/LogEvents", () => ({
  ...jest.requireActual("@/constants/LogEvents"),
  LOG_AREA: { APP: "renamed-app", CRASH: "renamed-crash" },
}));

jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: (area: string) => {
      mockCreate(area);
      return {
        e: (...args: unknown[]) => mockError(...args),
        w: (...args: unknown[]) => mockWarn(...args),
        i: (...args: unknown[]) => mockInfo(...args),
        hasPending: () => mockPending(),
      };
    },
    flushAllSync: (...args: unknown[]) => mockFlush(...args),
  },
}));

jest.mock("@/utils/crashHandler", () => ({
  writeNativePendingReport: (...args: unknown[]) => mockSentinel(...args),
}));

// The module holds a once-per-session drain guard, so every test needs a fresh instance.
const freshProcess = (): (() => Promise<void>) => {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("@/utils/nativeDiagnostics").processNativeDiagnostics;
};

describe("processNativeDiagnostics", () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockDrain.mockReset();
    mockAck.mockReset();
    mockError.mockReset();
    mockWarn.mockReset();
    mockInfo.mockReset();
    mockSentinel.mockReset();
    mockFlush.mockReset();
    mockPending.mockReset().mockReturnValue(false);
  });

  it("opens the crash file by its LOG_AREA name", () => {
    freshProcess();

    expect(mockCreate).toHaveBeenCalledWith(LOG_AREA.CRASH);
  });

  it("logs crash/anr at error and hang/memory at warn", async () => {
    mockDrain.mockResolvedValue([
      { id: "1", kind: NativeDiagnosticKind.CRASH, timestamp: 1, summary: "boom", detail: "stack" },
      { id: "2", kind: NativeDiagnosticKind.HANG, timestamp: 2, summary: "slow" },
      { id: "3", kind: NativeDiagnosticKind.MEMORY, timestamp: 3, summary: "oom" },
    ]);
    await freshProcess()();
    expect(mockError).toHaveBeenCalledTimes(1);
    expect(mockWarn).toHaveBeenCalledTimes(2);
  });

  it("prefixes log lines with the entry's own event time", async () => {
    mockDrain.mockResolvedValue([
      {
        id: "1",
        kind: NativeDiagnosticKind.CRASH,
        timestamp: Date.UTC(2026, 7, 1, 15, 41, 54),
        summary: "boom",
      },
    ]);
    await freshProcess()();
    expect(mockError).toHaveBeenCalledWith(
      "native-crash",
      expect.stringContaining("[at 2026-08-01T15:41:54.000Z]")
    );
  });

  it("writes a sentinel once when any crash/anr is present", async () => {
    mockDrain.mockResolvedValue([
      { id: "1", kind: NativeDiagnosticKind.ANR, timestamp: 1, summary: "ANR main" },
      { id: "2", kind: NativeDiagnosticKind.CRASH, timestamp: 2, summary: "SIGABRT" },
    ]);
    await freshProcess()();
    expect(mockSentinel).toHaveBeenCalledTimes(1);
  });

  it("stamps the sentinel with the build that died, not the build that drained", async () => {
    mockDrain.mockResolvedValue([
      {
        id: "1",
        kind: NativeDiagnosticKind.CRASH,
        timestamp: 1,
        summary: "boom",
        appVersion: "2.9.9 (503)",
      },
    ]);
    await freshProcess()();
    expect(mockSentinel).toHaveBeenCalledWith("native-crash", "boom", "2.9.9 (503)");
  });

  it("writes no sentinel for an OS reclaim the native side classified as killed", async () => {
    mockDrain.mockResolvedValue([
      {
        id: "1",
        kind: NativeDiagnosticKind.KILLED,
        timestamp: 1,
        summary: "killed exc=10/0 sig=9  v2.10.0",
      },
    ]);
    await freshProcess()();
    expect(mockSentinel).not.toHaveBeenCalled();
    expect(mockWarn).toHaveBeenCalledWith("native-killed", expect.stringContaining("sig=9"));
  });

  it("logs a routine close at info, with no sentinel", async () => {
    mockDrain.mockResolvedValue([
      {
        id: "1",
        kind: NativeDiagnosticKind.EXIT,
        timestamp: 1,
        summary: "exit reason=10 (user-requested)",
      },
    ]);
    await freshProcess()();
    expect(mockInfo).toHaveBeenCalledWith("native-exit", expect.stringContaining("user-requested"));
    expect(mockWarn).not.toHaveBeenCalled();
    expect(mockSentinel).not.toHaveBeenCalled();
  });

  it("does not write a sentinel for hang/memory only", async () => {
    mockDrain.mockResolvedValue([
      { id: "1", kind: NativeDiagnosticKind.HANG, timestamp: 1, summary: "slow" },
    ]);
    await freshProcess()();
    expect(mockSentinel).not.toHaveBeenCalled();
  });

  it("flushes logs to disk before acking the drained tokens", async () => {
    const order: string[] = [];
    mockFlush.mockImplementation(() => order.push("flush"));
    mockAck.mockImplementation(() => order.push("ack"));
    mockDrain.mockResolvedValue([
      { id: "1", kind: NativeDiagnosticKind.CRASH, timestamp: 1, summary: "boom", ackToken: "100" },
      { id: "2", kind: NativeDiagnosticKind.MEMORY, timestamp: 2, summary: "oom", ackToken: "200" },
    ]);
    await freshProcess()();
    expect(order).toEqual(["flush", "ack"]);
    expect(mockAck).toHaveBeenCalledWith(["100", "200"]);
  });

  it("does not ack when the crash log could not be written", async () => {
    mockPending.mockReturnValue(true);
    mockDrain.mockResolvedValue([
      { id: "1", kind: NativeDiagnosticKind.CRASH, timestamp: 1, summary: "boom", ackToken: "100" },
    ]);
    await freshProcess()();
    expect(mockFlush).toHaveBeenCalled();
    expect(mockAck).not.toHaveBeenCalled();
  });

  it("skips ack when entries carry no tokens (older native binary)", async () => {
    mockDrain.mockResolvedValue([
      { id: "1", kind: NativeDiagnosticKind.CRASH, timestamp: 1, summary: "boom" },
    ]);
    await freshProcess()();
    expect(mockAck).not.toHaveBeenCalled();
  });

  it("drains only once per module instance", async () => {
    mockDrain.mockResolvedValue([]);
    const process = freshProcess();
    await process();
    await process();
    expect(mockDrain).toHaveBeenCalledTimes(1);
  });

  it("never throws when drain rejects", async () => {
    mockDrain.mockRejectedValue(new Error("native boom"));
    await expect(freshProcess()()).resolves.toBeUndefined();
    expect(mockSentinel).not.toHaveBeenCalled();
  });

  it("does nothing on an empty drain", async () => {
    mockDrain.mockResolvedValue([]);
    await freshProcess()();
    expect(mockError).not.toHaveBeenCalled();
    expect(mockSentinel).not.toHaveBeenCalled();
    expect(mockAck).not.toHaveBeenCalled();
  });
});

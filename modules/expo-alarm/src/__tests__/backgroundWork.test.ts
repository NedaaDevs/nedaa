import { readFileSync } from "fs";
import { join } from "path";
import { Platform } from "react-native";

type Subject = Pick<
  typeof import("../index"),
  | "beginBackgroundWork"
  | "endBackgroundWork"
  | "holdAlarmDbWriteLock"
  | "BACKGROUND_WORK_REFUSED"
  | "BACKGROUND_TIME_EXPIRING_EVENT"
>;

/** The module over `nativeModule` on `os`, loaded fresh. */
const loadWith = (nativeModule: Record<string, jest.Mock> | null, os: typeof Platform.OS) => {
  jest.replaceProperty(Platform, "OS", os);
  jest.doMock("expo-modules-core", () => ({
    ...jest.requireActual("expo-modules-core"),
    requireOptionalNativeModule: () => nativeModule,
  }));
  let subject: Subject | undefined;
  jest.isolateModules(() => {
    subject = jest.requireActual<Subject>("../index");
  });
  return subject!;
};

afterEach(() => {
  jest.dontMock("expo-modules-core");
  jest.restoreAllMocks();
});

describe("background work", () => {
  it("asks iOS for background time and ends it by id", () => {
    const native = { beginBackgroundWork: jest.fn(() => 12), endBackgroundWork: jest.fn() };
    const { beginBackgroundWork, endBackgroundWork } = loadWith(native, "ios");
    expect(beginBackgroundWork("nedaa.db")).toBe(12);
    endBackgroundWork(12);
    expect(native.beginBackgroundWork).toHaveBeenCalledWith("nedaa.db");
    expect(native.endBackgroundWork).toHaveBeenCalledWith(12);
  });

  // The Swift defines both values; a rename there must fail here.
  it("names the refusal and the expiry event the Swift defines", () => {
    const subject = loadWith(null, "ios");
    const swift = (file: string) => readFileSync(join(__dirname, "../../ios", file), "utf8");
    const database = swift("AlarmDatabase.swift");
    const module = swift("ExpoAlarmModule.swift");
    const event = JSON.stringify(subject.BACKGROUND_TIME_EXPIRING_EVENT);
    expect(database).toContain(`static let refused = ${subject.BACKGROUND_WORK_REFUSED}\n`);
    expect(database).toMatch(/acquire\(waited: true\) else \{[^}]*return refused\n/);
    expect(module).toContain(`Events("onPlaybackFinished", ${event})`);
    expect(module).toContain(`sendEvent(${event}, [:])`);
  });

  it.each([
    ["android", { beginBackgroundWork: jest.fn(() => 12), endBackgroundWork: jest.fn() }],
    ["ios", null],
    ["ios", {}],
  ] as const)("is a no-op on %p without the native call", (os, native) => {
    const { beginBackgroundWork, endBackgroundWork } = loadWith(
      native as Record<string, jest.Mock> | null,
      os
    );
    expect(beginBackgroundWork("nedaa.db")).toBeNull();
    expect(() => endBackgroundWork(12)).not.toThrow();
  });
});

describe("holdAlarmDbWriteLock", () => {
  it.each([true, false])("reports cutShort %p from the native hold", async (cutShort) => {
    const native = { debugHoldAlarmDbWriteLock: jest.fn(async () => ({ cutShort })) };
    const { holdAlarmDbWriteLock } = loadWith(native, "ios");
    await expect(holdAlarmDbWriteLock(60)).resolves.toEqual({ cutShort });
  });
});

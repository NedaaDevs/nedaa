import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";
import { blockOf } from "@/test-helpers/sourceBlock";

// Swift and Kotlin cannot run under jest; these read the native source.
const read = (path: string) => readFileSync(join(REPO_ROOT, "modules/expo-alarm", path), "utf8");

const IOS_MODULE = read("ios/ExpoAlarmModule.swift");
const IOS_DB = read("ios/AlarmDatabase.swift");
const ANDROID_DB = read("android/src/main/java/expo/modules/alarm/AlarmDatabase.kt");

/** The last statement of a closure: what it answers. */
const lastStatement = (block: string): string =>
  block.slice(0, block.lastIndexOf("}")).trim().split("\n").at(-1)?.trim() ?? "";

describe("iOS native writes", () => {
  it.each([
    ["markAlarmCompleted", "AlarmDatabase.shared.markCompleted(id: id)"],
    ["deleteAlarmFromDB", "return deleted"],
    ["clearCompletedChallenges", "AlarmDatabase.shared.clearAllCompleted()"],
  ])("%s answers the database's result", (name, answer) => {
    expect(lastStatement(blockOf(IOS_MODULE, `Function("${name}")`))).toBe(answer);
  });

  it.each([
    "func markCompleted(",
    "func deleteAlarm(",
    "func clearAllCompleted(",
    "func setPendingChallenge(",
    "func setBypassState(",
    "func clearBypassState(",
    "func saveAlarm(",
  ])("%s returns whether the write held", (header) => {
    expect(blockOf(IOS_DB, header)).toContain("-> Bool");
  });

  it.each([
    ["func clearAllCompleted(", "Cleared completed"],
    ["func setPendingChallenge(", "Set pending challenge"],
    ["func setBypassState(", "Set bypass state"],
    ["func clearBypassState(", "Cleared bypass state"],
  ])("%s logs its success only when the write held", (header, message) => {
    const body = blockOf(IOS_DB, header);
    expect(body.slice(0, body.indexOf(message))).toContain("if ");
    expect(body).toContain("failed");
  });
});

describe("iOS write helpers", () => {
  it("clearPendingChallenge runs through the one transaction helper", () => {
    const body = blockOf(IOS_DB, "func clearPendingChallenge(");
    expect(body).toContain("inTransaction(");
    expect(body).not.toContain("BEGIN IMMEDIATE");
  });

  // An owner's clear can match no row: another alarm's challenge stays.
  it("clearPendingChallenge logs a clear only when a row was deleted", () => {
    const body = blockOf(IOS_DB, "func clearPendingChallenge(");
    expect(body.slice(0, body.indexOf("Cleared pending challenge"))).toContain("sqlite3_changes(");
  });

  it("execRaw logs a failed statement with SQLite's message", () => {
    expect(blockOf(IOS_DB, "private func execRaw(")).toContain("sqlite3_errmsg(db)");
  });
});

describe("Android native writes", () => {
  it("addToCompletedQueue logs an insert that wrote nothing", () => {
    const body = blockOf(ANDROID_DB, "fun addToCompletedQueue(");
    expect(body).toContain('insert("completed_queue"');
    expect(body).toContain("== -1L");
    expect(body).toContain("AlarmLogger.getInstance(context).e(");
  });
});

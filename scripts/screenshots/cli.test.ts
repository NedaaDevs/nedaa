import { describe, expect, test } from "bun:test";
import { ALL, parseArgs, pickList, pickOne, pickSeconds } from "./cli.ts";

describe("parseArgs", () => {
  test("reads the command and its --key=value flags", () => {
    expect(parseArgs(["raw", "--locales=ms,ur", "--force"])).toEqual({
      command: "raw",
      flags: { locales: "ms,ur", force: "true" },
    });
  });

  test("treats a lone --list as the list command", () => {
    expect(parseArgs(["--list", "--platform=android"])).toEqual({
      command: "list",
      flags: { platform: "android" },
    });
  });

  test("rejects a flag it cannot read", () => {
    expect(() => parseArgs(["raw", "-x"])).toThrow(/-x/);
  });
});

describe("pickList", () => {
  const valid = ["en", "ar", "ms"] as const;

  test("falls back when the flag is absent", () => {
    expect(pickList("locales", undefined, valid, ["en"])).toEqual(["en"]);
  });

  test("expands all to every valid value", () => {
    expect(pickList("locales", ALL, valid, [])).toEqual(["en", "ar", "ms"]);
  });

  test("keeps the order given and drops repeats", () => {
    expect(pickList("locales", "ms, en,ms", valid, [])).toEqual(["ms", "en"]);
  });

  test("names the valid values when one is unknown", () => {
    expect(() => pickList("locales", "en,fr", valid, [])).toThrow(
      "Unknown --locales: fr. Valid: en, ar, ms, all"
    );
  });

  test("rejects a list that names nothing", () => {
    expect(() => pickList("locales", " , ", valid, [])).toThrow(/--locales names nothing/);
  });
});

describe("pickOne", () => {
  test("returns the fallback or the one valid value given", () => {
    expect(pickOne("platform", undefined, ["ios", "android"], "ios")).toBe("ios");
    expect(pickOne("platform", "android", ["ios", "android"], "ios")).toBe("android");
  });

  test("names the valid values when the value is unknown", () => {
    expect(() => pickOne("platform", "web", ["ios", "android"], "ios")).toThrow(
      "Unknown --platform: web. Valid: ios, android"
    );
  });
});

describe("pickSeconds", () => {
  test("reads whole seconds as milliseconds", () => {
    expect(pickSeconds("ready-timeout", "600", 120_000)).toBe(600_000);
  });

  test("gives the fallback when the flag is absent", () => {
    expect(pickSeconds("ready-timeout", undefined, 120_000)).toBe(120_000);
  });

  test("throws on a number too large to wait on", () => {
    for (const big of [`1${"0".repeat(306)}`, "9007199254741"]) {
      expect(() => pickSeconds("ready-timeout", big, 120_000)).toThrow(
        "--ready-timeout is too large"
      );
    }
  });

  test("throws on anything but a positive whole number", () => {
    for (const bad of ["0", "-5", "1.5", "ten", ""]) {
      expect(() => pickSeconds("ready-timeout", bad, 120_000)).toThrow(
        "--ready-timeout takes a positive whole number of seconds"
      );
    }
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  APP_SETUP_STEP,
  HOOK_SETUP_STEP,
  LOG_AREA,
  LOG_EVENT,
  LOG_FIELD,
  LOG_LEVEL,
  SETUP_STEP,
  type LogEventSpec,
} from "@/constants/LogEvents";
import { cleanError, formatEvent } from "@/utils/logEvent";

const MESSAGE_MASK_FIXTURE = join(
  __dirname,
  "../../../modules/expo-alarm/fixtures/log-message-masks.tsv"
);
const messageMaskRows = readFileSync(MESSAGE_MASK_FIXTURE, "utf8")
  .split(/\r?\n/)
  .slice(1)
  .filter(function hasCells(line) {
    return line.length > 0;
  })
  .map(function splitCells(line) {
    return line.split("\t");
  });

/** A city name in Arabic script, built from code points. */
const ARABIC_CITY = String.fromCodePoint(0x0627, 0x0644, 0x0631, 0x064a, 0x0627, 0x0636);

const SIZE = { SMALL: "small", LARGE: "large" } as const;

// A spec with one field of each kind, so each rule is tested on its own.
const SAMPLE = {
  name: "sample.done",
  area: LOG_AREA.APP,
  level: LOG_LEVEL.INFO,
  fields: {
    count: LOG_FIELD.NUMBER,
    ok: LOG_FIELD.BOOLEAN,
    size: SIZE,
    route: LOG_FIELD.ROUTE,
  },
} as const satisfies LogEventSpec;

const VALID = { count: 12, ok: true, size: SIZE.SMALL, route: ["settings"] };

const field = (text: string, key: string): string | undefined =>
  text.split("\n")[0].match(new RegExp(`(?:^| )${key}=(\\S+)`))?.[1];

describe("event names", () => {
  const events: LogEventSpec[] = Object.values(LOG_EVENT);

  it("are unique", () => {
    const names = events.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("are an area and an action, both lower snake case", () => {
    for (const { name } of events) expect(name).toMatch(/^[a-z]+\.[a-z_]+$/);
  });

  it("declare lower snake case field names", () => {
    for (const e of events) {
      for (const key of Object.keys(e.fields)) expect(key).toMatch(/^[a-z][a-z_]*$/);
    }
  });
});

describe("setup steps", () => {
  it("are the hook's steps and appSetup's steps, none named twice", () => {
    const hook = Object.values(HOOK_SETUP_STEP);
    const app = Object.values(APP_SETUP_STEP);

    expect(new Set([...hook, ...app]).size).toBe(hook.length + app.length);
    expect(Object.values(SETUP_STEP).sort()).toEqual([...hook, ...app].sort());
  });
});

describe("formatEvent", () => {
  it("writes the name, then each declared field in declared order", () => {
    const { ok, size, route, count } = VALID;

    expect(formatEvent(SAMPLE, { route, size, ok, count })).toBe(
      `${SAMPLE.name} count=12 ok=true size=small route=/settings`
    );
  });

  it("drops a field the event does not declare", () => {
    expect(formatEvent(SAMPLE, { ...VALID, extra: 1 })).not.toContain("extra");
  });

  it("refuses a word outside the field's set", () => {
    expect(field(formatEvent(SAMPLE, { ...VALID, size: "huge" }), "size")).toBe("?");
  });

  it("refuses a fraction, text or an unsafe number in a number field", () => {
    for (const count of [21.4225, "12", Number.NaN, Number.MAX_VALUE]) {
      expect(field(formatEvent(SAMPLE, { ...VALID, count }), "count")).toBe("?");
    }
  });

  it("refuses anything but true or false in a yes-or-no field", () => {
    expect(field(formatEvent(SAMPLE, { ...VALID, ok: "yes" }), "ok")).toBe("?");
  });

  it("marks a missing field", () => {
    const { count: _count, ...rest } = VALID;
    expect(field(formatEvent(SAMPLE, rest), "count")).toBe("?");
  });

  it("joins route segments with groups, parameters and the not-found screen", () => {
    const shown = (route: string[]) => field(formatEvent(SAMPLE, { ...VALID, route }), "route");

    expect(shown([])).toBe("/");
    expect(shown(["(tabs)", "athkar"])).toBe("/(tabs)/athkar");
    expect(shown(["settings", "alarm", "[type]"])).toBe("/settings/alarm/[type]");
    expect(shown(["[...rest]"])).toBe("/[...rest]");
    expect(shown(["+not-found"])).toBe("/+not-found");
  });

  it("refuses a route that is not a pattern's segments", () => {
    for (const route of [
      "/settings",
      ["quran", "12.5"],
      ["Users", "name", "Documents"],
      ["https:", "", "example.com"],
      ["a", "b", "c", "d", "e", "f"],
      ["location", "makkah"],
    ]) {
      expect(field(formatEvent(SAMPLE, { ...VALID, route }), "route")).toBe("?");
    }
  });

  it("writes an error's fields after the event's, and its frames on lines below", () => {
    const error = new TypeError("render failed");
    error.stack = "TypeError: render failed\n    at render (index.bundle:1:20)";

    expect(formatEvent(SAMPLE, VALID, error)).toBe(
      `${SAMPLE.name} count=12 ok=true size=small route=/settings` +
        ' error.type=TypeError error.message="render failed"\n  at render:1:20'
    );
  });
});

describe("cleanError", () => {
  it("keeps the type, code, HTTP status and cause", () => {
    const cause = Object.assign(new RangeError("timeout"), { code: "E_LOCATION_TIMEOUT" });
    const error = Object.assign(new Error("outer", { cause }), {
      code: "ERR_NETWORK",
      status: 503,
    });

    expect(cleanError(error)).toMatchObject({
      type: "Error",
      code: "ERR_NETWORK",
      status: 503,
      cause: { type: "RangeError", code: "E_LOCATION_TIMEOUT", message: "timeout" },
    });
  });

  it("drops a code or status that is not one", () => {
    const error = Object.assign(new Error("x"), { code: "Riyadh", status: 21.4 });

    const cleaned = cleanError(error);

    expect(cleaned.code).toBeUndefined();
    expect(cleaned.status).toBeUndefined();
  });

  it.each(messageMaskRows)("masks message %p as %p", function (input, expected) {
    expect(cleanError(new Error(input)).message).toBe(expected);
  });

  it("masks digits and leaves every other word as written", () => {
    const message = `fetch failed near 21.4225 for 'note' in Riyadh ${ARABIC_CITY}`;

    expect(cleanError(new Error(message)).message).toBe(
      `fetch failed near <num> for 'note' in Riyadh ${ARABIC_CITY}`
    );
  });

  it("keeps each frame's function and position, not its file", () => {
    const error = new Error("x");
    error.stack = [
      "Error: x",
      "    at OnboardingScreen (/var/containers/Bundle/App/main.jsbundle:1:2345)",
      "    at anonymous (address at index.android.bundle:1:99)",
      "render@https://localhost:8081/index.bundle:12:3",
      "    at /data/app/x/base.apk:4:5",
    ].join("\n");

    expect(cleanError(error).frames).toEqual([
      "OnboardingScreen:1:2345",
      "anonymous:1:99",
      "render:12:3",
      "?:4:5",
    ]);
  });

  it("reads frames only below the stack's message lines", () => {
    const message = "x\n    at load (x:21:4225)\nat Makkah (04:12:33)";
    const error = new Error(message);
    error.stack = `Error: ${message}\n    at load (index.bundle:1:2)`;

    expect(cleanError(error).frames).toEqual(["load:1:2"]);
  });

  it("masks digits in any script and with any decimal separator", () => {
    const arabic = String.fromCodePoint(0x0662, 0x0661, 0x066b, 0x0664, 0x0662);

    expect(cleanError(new Error(`at ${arabic} or 21,42 or 4821`)).message).toBe(
      "at <num> or <num> or <num>"
    );
  });

  it("masks a very long message in bounded time", () => {
    const started = Date.now();
    cleanError(new Error("a".repeat(20_000)));

    expect(Date.now() - started).toBeLessThan(100);
  });

  it("cleans a thrown value that is not an Error", () => {
    expect(cleanError("load 4821 failed")).toEqual({
      type: "string",
      message: "load <num> failed",
      frames: [],
    });
  });
});

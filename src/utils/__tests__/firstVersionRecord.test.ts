import {
  ESTIMATE_SOURCE,
  FIRST_RUN_FIELD,
  FIRST_VERSION_ORIGIN,
  FIRST_VERSION_SCHEMA,
  PERSIST_STATE_FIELD,
  PRE_RECORD_MAJOR,
  PRIOR_STATE_KEY,
  UPGRADE_PATH_FIELD,
} from "@/constants/FirstVersion";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import type { FirstVersionRecord, PriorStateSnapshot } from "@/types/firstVersion";
import {
  decideFirstVersionRecord,
  formatFirstVersionRecord,
  parseFirstVersionRecord,
  withEstimatedStart,
} from "@/utils/firstVersionRecord";

const NOW = new Date("2027-01-02T10:00:00.000Z");
const LATER = new Date("2028-03-04T09:00:00.000Z");
const INSTALLED = new Date("2024-05-06T07:00:00.000Z");
const RUNNING = "3.0.0";

const EMPTY: PriorStateSnapshot = {
  [PRIOR_STATE_KEY.APP]: null,
  [PRIOR_STATE_KEY.LOCATION]: null,
  [PRIOR_STATE_KEY.SESSION_COUNT]: null,
  [PRIOR_STATE_KEY.SESSION_VERSION]: null,
};

const persisted = (state: Record<string, unknown>) =>
  JSON.stringify({ [PERSIST_STATE_FIELD]: state, version: 0 });

const withPrior = (values: Partial<PriorStateSnapshot>): PriorStateSnapshot => ({
  ...EMPTY,
  ...values,
});

const decide = (overrides: Partial<Parameters<typeof decideFirstVersionRecord>[0]> = {}) =>
  decideFirstVersionRecord({
    stored: null,
    prior: EMPTY,
    runningVersion: RUNNING,
    now: NOW,
    ...overrides,
  });

/** A decision the case expects to exist; fails the test otherwise. */
const decided = (overrides: Partial<Parameters<typeof decideFirstVersionRecord>[0]> = {}) => {
  const record = decide(overrides);
  if (record === null) throw new Error("expected a record");
  return record;
};

const FIRST_ROW = { major: 3, version: RUNNING, firstSeenAt: NOW.toISOString() };

const UPGRADER = withPrior({
  [PRIOR_STATE_KEY.APP]: persisted({ [FIRST_RUN_FIELD]: false }),
  [PRIOR_STATE_KEY.SESSION_COUNT]: "12",
  [PRIOR_STATE_KEY.SESSION_VERSION]: "2.10.14",
});

describe("decideFirstVersionRecord: first launch with the record", () => {
  it("records a new install on the running version when no earlier state exists", () => {
    expect(decide()).toEqual({
      schema: FIRST_VERSION_SCHEMA,
      start: { origin: FIRST_VERSION_ORIGIN.NEW_INSTALL, major: 3, version: RUNNING },
      recordedAt: NOW.toISOString(),
      majors: [FIRST_ROW],
    });
  });

  it("records an upgrade from the stored earlier version, with the estimate left to fill", () => {
    expect(decide({ prior: UPGRADER })).toEqual({
      schema: FIRST_VERSION_SCHEMA,
      start: {
        origin: FIRST_VERSION_ORIGIN.UPGRADE,
        major: 2,
        lastPriorVersion: "2.10.14",
        setupCompleted: true,
        estimatedStart: null,
      },
      recordedAt: NOW.toISOString(),
      majors: [FIRST_ROW],
    });
  });

  it("assumes the pre-record major when the earlier state stores no version", () => {
    const prior = withPrior({ [PRIOR_STATE_KEY.APP]: persisted({ [FIRST_RUN_FIELD]: false }) });

    expect(decide({ prior })?.start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      major: PRE_RECORD_MAJOR,
      lastPriorVersion: null,
      setupCompleted: true,
    });
  });

  it.each([
    ["only the session count", { [PRIOR_STATE_KEY.SESSION_COUNT]: "1" }],
    ["first-run still open", { [PRIOR_STATE_KEY.APP]: persisted({ [FIRST_RUN_FIELD]: true }) }],
    ["only a location", { [PRIOR_STATE_KEY.LOCATION]: persisted({ lastKnownCoords: null }) }],
  ])("records an upgrade with setup not completed: %s", (_, values) => {
    expect(decide({ prior: withPrior(values) })?.start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      major: PRE_RECORD_MAJOR,
      setupCompleted: false,
    });
  });

  it("returns nothing when the running version has no readable major", () => {
    expect(decide({ runningVersion: "dev" })).toBeNull();
  });
});

describe("decideFirstVersionRecord: later launches", () => {
  const firstRecord = decided({ prior: UPGRADER });
  const stored = JSON.stringify(firstRecord);

  it("rewrites nothing on a later launch of the same major", () => {
    expect(decide({ stored, runningVersion: "3.2.1", now: LATER })).toBeNull();
  });

  it("appends one row on the first launch of a new major and keeps the start", () => {
    const next = decide({ stored, runningVersion: "4.0.1", now: LATER });

    expect(next).toEqual({
      ...firstRecord,
      majors: [
        ...firstRecord.majors,
        { major: 4, version: "4.0.1", firstSeenAt: LATER.toISOString() },
      ],
    });
  });

  it.each([
    ["a newer schema", { ...firstRecord, schema: FIRST_VERSION_SCHEMA + 1 }],
    ["this schema with an unknown start origin", { ...firstRecord, start: { origin: "later" } }],
    [
      "this schema with an unknown estimate source",
      {
        ...firstRecord,
        start: { ...firstRecord.start, estimatedStart: { estimatedAt: "x", source: "later" } },
      },
    ],
  ])("leaves a record from a newer build untouched: %s", (_, newer) => {
    const stored = JSON.stringify(newer);

    expect(decide({ stored, prior: UPGRADER, runningVersion: "4.0.1" })).toBeNull();
  });
});

describe("decideFirstVersionRecord: record missing or unreadable", () => {
  const UNKNOWN_RECORD = {
    schema: FIRST_VERSION_SCHEMA,
    start: { origin: FIRST_VERSION_ORIGIN.UNKNOWN },
    recordedAt: NOW.toISOString(),
    majors: [FIRST_ROW],
  };

  it.each([
    [
      "missing, session version from this major",
      null,
      { [PRIOR_STATE_KEY.SESSION_VERSION]: "3.0.0" },
    ],
    [
      "missing, app state written by this major",
      null,
      {
        [PRIOR_STATE_KEY.APP]: persisted({
          [FIRST_RUN_FIELD]: false,
          [UPGRADE_PATH_FIELD]: UPGRADE_PATH_STATE.DONE,
        }),
      },
    ],
    [
      "missing, app state of a 2.x-numbered build that persists the upgrade path",
      null,
      {
        [PRIOR_STATE_KEY.APP]: persisted({
          [FIRST_RUN_FIELD]: false,
          [UPGRADE_PATH_FIELD]: UPGRADE_PATH_STATE.DONE,
        }),
        [PRIOR_STATE_KEY.SESSION_COUNT]: "4",
        [PRIOR_STATE_KEY.SESSION_VERSION]: "2.10.14",
      },
    ],
  ])("records an unknown start, not a new install: %s", (_, stored, values) => {
    expect(decide({ stored, prior: withPrior(values) })).toEqual(UNKNOWN_RECORD);
  });

  it.each([
    ["not JSON, no earlier state", "{not json", EMPTY],
    ["not JSON, 2.x state beside it", "{not json", UPGRADER],
    ["wrong shape", JSON.stringify({ schema: FIRST_VERSION_SCHEMA }), EMPTY],
    ["an older schema", JSON.stringify({ schema: 0 }), EMPTY],
  ])(
    "records a corrupt record as an unknown start, never a new install: %s",
    (_, stored, prior) => {
      expect(decide({ stored, prior })).toEqual(UNKNOWN_RECORD);
    }
  );
});

describe("withEstimatedStart", () => {
  const upgrade = decided({ prior: UPGRADER });

  it("fills an upgrade's missing estimate from an install time before the record", () => {
    expect(withEstimatedStart(upgrade, INSTALLED)?.start).toMatchObject({
      estimatedStart: {
        estimatedAt: INSTALLED.toISOString(),
        source: ESTIMATE_SOURCE.INSTALL_TIME,
      },
    });
  });

  it.each([
    ["no install time", upgrade, null],
    ["an install time not before the record", upgrade, NOW],
    ["a new install", decided(), INSTALLED],
    ["an unknown start", decided({ stored: "{" }), INSTALLED],
    ["an unreadable record date", { ...upgrade, recordedAt: "not a date" }, INSTALLED],
  ])("changes nothing for %s", (_, record: FirstVersionRecord, installedAt) => {
    expect(withEstimatedStart(record, installedAt)).toBeNull();
  });

  it("never replaces an estimate already stored", () => {
    const filled = withEstimatedStart(upgrade, INSTALLED);
    if (filled === null) throw new Error("expected a filled record");

    expect(withEstimatedStart(filled, new Date("2023-01-01T00:00:00.000Z"))).toBeNull();
  });
});

describe("parseFirstVersionRecord", () => {
  it("reads back a record it decided", () => {
    const record = decided();
    expect(parseFirstVersionRecord(JSON.stringify(record))).toEqual(record);
  });

  it.each([
    ["nothing stored", null],
    ["not JSON", "{"],
    ["a newer schema", JSON.stringify({ ...decided(), schema: FIRST_VERSION_SCHEMA + 1 })],
    ["an unknown origin", JSON.stringify({ ...decided(), start: { origin: "elsewhere" } })],
    ["a malformed row", JSON.stringify({ ...decided(), majors: [{ major: "3" }] })],
  ])("returns null for %s", (_, raw) => {
    expect(parseFirstVersionRecord(raw)).toBeNull();
  });
});

describe("formatFirstVersionRecord", () => {
  it("prints an upgrade with its exact and estimated dates apart", () => {
    const upgrade = withEstimatedStart(decided({ prior: UPGRADER }), INSTALLED);

    expect(formatFirstVersionRecord(JSON.stringify(upgrade))).toBe(
      [
        "start: upgrade from 2 (last 2.10.14, setup completed)",
        `recorded (UTC): ${NOW.toISOString()} (exact)`,
        `estimated start (UTC): ${INSTALLED.toISOString()} (install_time)`,
        `major 3: 3.0.0 since (UTC) ${NOW.toISOString()}`,
      ].join("\n")
    );
  });

  it("prints a new install", () => {
    expect(formatFirstVersionRecord(JSON.stringify(decided()))).toBe(
      [
        "start: new install on 3.0.0",
        `recorded (UTC): ${NOW.toISOString()} (exact)`,
        `major 3: 3.0.0 since (UTC) ${NOW.toISOString()}`,
      ].join("\n")
    );
  });

  const ROW_4 = { major: 4, version: "4.1.0", firstSeenAt: LATER.toISOString() };
  const upgradeStart = (start: Record<string, unknown>) =>
    JSON.stringify({
      schema: FIRST_VERSION_SCHEMA,
      start: {
        origin: FIRST_VERSION_ORIGIN.UPGRADE,
        major: PRE_RECORD_MAJOR,
        lastPriorVersion: "2.10.14",
        setupCompleted: true,
        estimatedStart: null,
        ...start,
      },
      recordedAt: NOW.toISOString(),
      majors: [FIRST_ROW],
    });

  it.each([
    [
      "an unknown start",
      JSON.stringify(decided({ stored: "{" })),
      ["start: unknown", `recorded (UTC): ${NOW.toISOString()} (exact)`],
    ],
    [
      "an upgrade with no earlier version stored",
      upgradeStart({ lastPriorVersion: null }),
      ["start: upgrade from 2 (last unknown, setup completed)"],
    ],
    [
      "an upgrade with setup not completed",
      upgradeStart({ setupCompleted: false }),
      ["start: upgrade from 2 (last 2.10.14, setup not completed)"],
    ],
    [
      "several majors",
      JSON.stringify({ ...decided(), majors: [FIRST_ROW, ROW_4] }),
      [
        `major 3: 3.0.0 since (UTC) ${NOW.toISOString()}`,
        `major 4: 4.1.0 since (UTC) ${LATER.toISOString()}`,
      ],
    ],
  ])("prints %s", (_, raw, lines) => {
    const printed = formatFirstVersionRecord(raw).split("\n");

    expect(printed).toEqual(expect.arrayContaining(lines));
  });

  it("omits the estimate line while the estimate is empty", () => {
    const printed = formatFirstVersionRecord(upgradeStart({ estimatedStart: null }));

    expect(printed).not.toContain("estimated start");
  });

  it.each([
    ["nothing stored", null, "(no record)"],
    ["an unreadable value", "{", "(unreadable record)"],
    [
      "a newer schema",
      JSON.stringify({ schema: FIRST_VERSION_SCHEMA + 1 }),
      "(record from a newer build)",
    ],
  ])("prints a placeholder for %s", (_, raw, expected) => {
    expect(formatFirstVersionRecord(raw)).toBe(expected);
  });
});

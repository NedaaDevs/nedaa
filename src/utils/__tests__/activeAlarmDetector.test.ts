import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALARM_OUTCOME } from "expo-alarm";

import {
  ACTIVE_ALARM_SOURCE,
  ALARM_DEFAULTS,
  ALARM_SCREEN_READ_TIMEOUT_MS,
} from "@/constants/Alarm";
import { ScheduledAlarmType } from "@/enums/alarm";
import { argsOf, nativeResults, resetNativeLog } from "@/test-helpers/expoAlarmLog";
import { detectActiveAlarm, detectSnoozedAlarm, endsByAge } from "@/utils/activeAlarmDetector";
import { generateDeterministicUUID, getQuietKey } from "@/utils/alarmId";

const mockComplete = jest.fn((_id: string, _ending: object) => Promise.resolve());
jest.mock("expo-alarm", () => jest.requireActual("@/test-helpers/expoAlarmLog").expoAlarmLogModule);
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));
jest.mock("@/utils/alarmScheduler", () => ({
  completeAndRescheduleAlarm: (id: string, ending: object) => mockComplete(id, ending),
}));

const ALARM_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const HOUR = 60 * 60 * 1000;
const RINGING = { SELF: "self", OTHER: "other", NONE: "none" } as const;
type Ringing = (typeof RINGING)[keyof typeof RINGING];
const RINGING_ID: Record<Ringing, string | null> = {
  [RINGING.SELF]: ALARM_ID,
  [RINGING.OTHER]: OTHER_ID,
  [RINGING.NONE]: null,
};

// The Android JVM test PendingChallengeRuleTest reads the same table.
const FIXTURE = join(
  __dirname,
  "..",
  "..",
  "..",
  "modules",
  "expo-alarm",
  "fixtures",
  "stale-rule.tsv"
);
const sharedRows = readFileSync(FIXTURE, "utf8")
  .split("\n")
  .slice(1)
  .filter((line) => line.length > 0)
  .map((line) => {
    const [ringing, ageMs, ends] = line.split("\t");
    return { ringing: ringing as Ringing, ageMs: Number(ageMs), ends: ends === String(true) };
  });

const pastDueRecord = (ageMs: number) => ({
  [ALARM_ID]: {
    alarmId: ALARM_ID,
    alarmType: ScheduledAlarmType.FAJR,
    title: ScheduledAlarmType.FAJR,
    triggerTime: Date.now() - ageMs,
    liveActivityId: null,
    snoozeCount: 0,
  },
});

const pendingRow = (ageMs: number) => ({
  alarmId: ALARM_ID,
  alarmType: ScheduledAlarmType.FAJR,
  title: ScheduledAlarmType.FAJR,
  timestamp: Date.now() - ageMs,
});

beforeEach(() => {
  mockComplete.mockClear();
  resetNativeLog();
  nativeResults.getRingingAlarmId = null;
  nativeResults.getFutureAlarmIds = [];
  nativeResults.getCompletedAlarmIds = [];
  nativeResults.getPendingChallenge = null;
});

describe("endsByAge", () => {
  it.each(sharedRows)("ringing $ringing, $ageMs ms old: ends $ends", ({ ringing, ageMs, ends }) => {
    expect(endsByAge(ALARM_ID, ageMs, RINGING_ID[ringing])).toBe(ends);
  });

  it("uses the JS stale threshold", () => {
    expect(sharedRows.some((row) => row.ageMs === ALARM_DEFAULTS.STALE_ALARM_THRESHOLD_MS)).toBe(
      true
    );
  });
});

describe("detectActiveAlarm", () => {
  const OLD = 3 * HOUR;

  // The native ringing id, and whether the alarm is still found active
  // (otherwise it is abandoned). iOS reads null: androidReads.test.ts.
  const table = [
    { ringingId: ALARM_ID, active: true },
    { ringingId: null, active: false },
    { ringingId: OTHER_ID, active: false },
  ];

  describe.each([
    { path: "a pending challenge", source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE, pending: true },
    { path: "a past-due record", source: ACTIVE_ALARM_SOURCE.PAST_DUE, pending: false },
  ])("$path, 3 h old", ({ source, pending }) => {
    it.each(table)("with ringing id $ringingId: active $active", async (row) => {
      nativeResults.getRingingAlarmId = row.ringingId;
      if (pending) nativeResults.getPendingChallenge = pendingRow(OLD);

      const active = await detectActiveAlarm(pending ? {} : pastDueRecord(OLD));

      if (row.active) {
        expect(active).toMatchObject({ alarmId: ALARM_ID, source });
        expect(mockComplete).not.toHaveBeenCalled();
      } else {
        expect(active).toBeNull();
        expect(mockComplete).toHaveBeenCalledWith(ALARM_ID, { outcome: ALARM_OUTCOME.ABANDONED });
      }
    });
  });

  // Alarm 2 fired while alarm 1 rang past 2 h, so native deferred it by a
  // minute; alarm 1 is then solved and the app comes to the front.
  it("leaves a deferred alarm to ring when the alarm before it is solved", async () => {
    nativeResults.getCompletedAlarmIds = [OTHER_ID];
    nativeResults.getRingingAlarmId = null;
    nativeResults.getFutureAlarmIds = [ALARM_ID];

    const active = await detectActiveAlarm(pastDueRecord(OLD));

    expect(active).toBeNull();
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it("keeps a pending challenge whose ring starts during the reads", async () => {
    nativeResults.getPendingChallenge = () => {
      nativeResults.getRingingAlarmId = ALARM_ID;
      return pendingRow(OLD);
    };

    const active = await detectActiveAlarm({});

    expect(active).toMatchObject({
      alarmId: ALARM_ID,
      source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE,
    });
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it("keeps a past-due alarm whose ring starts while an earlier one is abandoned", async () => {
    const [record] = Object.values(pastDueRecord(OLD));
    mockComplete.mockImplementationOnce(() => {
      nativeResults.getRingingAlarmId = ALARM_ID;
      return Promise.resolve();
    });

    const active = await detectActiveAlarm({
      [OTHER_ID]: { ...record, alarmId: OTHER_ID },
      [ALARM_ID]: record,
    });

    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(mockComplete).toHaveBeenCalledWith(OTHER_ID, { outcome: ALARM_OUTCOME.ABANDONED });
    expect(active).toMatchObject({ alarmId: ALARM_ID, source: ACTIVE_ALARM_SOURCE.PAST_DUE });
  });

  it("finds a deferred alarm whose ring starts while an earlier one is abandoned", async () => {
    const [record] = Object.values(pastDueRecord(OLD));
    nativeResults.getFutureAlarmIds = [ALARM_ID];
    mockComplete.mockImplementationOnce(() => {
      nativeResults.getRingingAlarmId = ALARM_ID;
      return Promise.resolve();
    });

    const active = await detectActiveAlarm({
      [OTHER_ID]: { ...record, alarmId: OTHER_ID },
      [ALARM_ID]: record,
    });

    expect(active).toMatchObject({ alarmId: ALARM_ID, source: ACTIVE_ALARM_SOURCE.PAST_DUE });
  });

  it("keeps a stale pending challenge whose alarm native re-armed for later", async () => {
    nativeResults.getPendingChallenge = pendingRow(OLD);
    nativeResults.getFutureAlarmIds = [ALARM_ID];

    const active = await detectActiveAlarm({});

    expect(active).toMatchObject({
      alarmId: ALARM_ID,
      source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE,
    });
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it("does not show a deferred alarm as ringing before its new time", async () => {
    nativeResults.getFutureAlarmIds = [ALARM_ID];

    expect(await detectActiveAlarm(pastDueRecord(5 * 60 * 1000))).toBeNull();
  });
});

describe("detectActiveAlarm while a native call ahead of it never answers", () => {
  const never = () => new Promise<never>(() => undefined);
  const STALE_AGE = ALARM_DEFAULTS.STALE_ALARM_THRESHOLD_MS + HOUR;
  // A stale ending outlives its test, so each test ends its own stale id.
  const STALE_BEHIND = "33333333-3333-4333-8333-333333333333";
  const STALE_TWICE = "44444444-4444-4444-8444-444444444444";
  /** A stale record listed before a due one, as the store may hold them. */
  const staleThenDue = (staleId: string) => ({
    [staleId]: {
      ...pastDueRecord(STALE_AGE)[ALARM_ID],
      alarmId: staleId,
      triggerTime: Date.now() - STALE_AGE,
    },
    ...pastDueRecord(60_000),
  });
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());
  /** A read that answers `value` once `ms` pass. */
  const answersAfter = (ms: number, value: unknown) => () =>
    new Promise((resolve) => setTimeout(() => resolve(value), ms));
  /** Whether `work` settles within `ms`. */
  const settlesWithin = async (work: Promise<unknown>, ms: number) => {
    let settled = false;
    void work.then(() => (settled = true));
    await jest.advanceTimersByTimeAsync(ms);
    return settled;
  };

  it("still finds the past-due alarm when the completed list answers just in time", async () => {
    nativeResults.getCompletedAlarmIds = answersAfter(ALARM_SCREEN_READ_TIMEOUT_MS - 1, []);
    const found = detectActiveAlarm(pastDueRecord(60_000));
    await jest.advanceTimersByTimeAsync(ALARM_SCREEN_READ_TIMEOUT_MS);

    await expect(found).resolves.toMatchObject({ source: ACTIVE_ALARM_SOURCE.PAST_DUE });
  });

  it("opens the challenge native names when it answers just in time", async () => {
    nativeResults.getPendingChallenge = answersAfter(
      ALARM_SCREEN_READ_TIMEOUT_MS - 1,
      pendingRow(60_000)
    );
    const found = detectActiveAlarm({});
    await jest.advanceTimersByTimeAsync(ALARM_SCREEN_READ_TIMEOUT_MS);

    await expect(found).resolves.toMatchObject({
      source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE,
    });
  });

  it("opens nothing from the store when the completed list never answers", async () => {
    // Native may hold this alarm completed: a Stop the app could not yet read.
    nativeResults.getCompletedAlarmIds = never;
    nativeResults.getPendingChallenge = never;
    const found = detectActiveAlarm(pastDueRecord(60_000));
    await jest.advanceTimersByTimeAsync(2 * ALARM_SCREEN_READ_TIMEOUT_MS);

    await expect(found).resolves.toBeNull();
  });

  it("still opens the alarm whose open challenge native names", async () => {
    nativeResults.getCompletedAlarmIds = never;
    nativeResults.getPendingChallenge = pendingRow(60_000);
    const found = detectActiveAlarm(pastDueRecord(60_000));
    await jest.advanceTimersByTimeAsync(ALARM_SCREEN_READ_TIMEOUT_MS);

    await expect(found).resolves.toMatchObject({
      alarmId: ALARM_ID,
      source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE,
    });
  });

  it("asks once: a held read is not queued again behind itself", async () => {
    nativeResults.getPendingChallenge = never;
    const found = detectActiveAlarm(pastDueRecord(60_000));
    await jest.advanceTimersByTimeAsync(10 * ALARM_SCREEN_READ_TIMEOUT_MS);
    await found;

    expect(argsOf("getPendingChallenge")).toHaveLength(1);
  });

  it("finds the due alarm behind a stale one whose ending never settles", async () => {
    mockComplete.mockImplementation(never);
    const found = detectActiveAlarm(staleThenDue(STALE_BEHIND));
    expect(await settlesWithin(found, ALARM_SCREEN_READ_TIMEOUT_MS - 1)).toBe(false);
    await jest.advanceTimersByTimeAsync(1);

    await expect(found).resolves.toMatchObject({
      alarmId: ALARM_ID,
      source: ACTIVE_ALARM_SOURCE.PAST_DUE,
    });
  });

  it("ends a stale alarm once, however often it is found before that ends", async () => {
    mockComplete.mockImplementation(never);
    const first = detectActiveAlarm(staleThenDue(STALE_TWICE));
    const second = detectActiveAlarm(staleThenDue(STALE_TWICE));
    await jest.advanceTimersByTimeAsync(ALARM_SCREEN_READ_TIMEOUT_MS);
    await Promise.all([first, second]);

    expect(mockComplete.mock.calls.filter(([id]) => id === STALE_TWICE)).toHaveLength(1);
  });
});

describe("detectActiveAlarm when the challenge read fails", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each([
    ["an error", new Error("database locked")],
    ["no reason", undefined],
  ])("asks again after a rejection with %s, and uses the answer", async (_label, reason) => {
    let calls = 0;
    nativeResults.getPendingChallenge = () => {
      calls += 1;
      return calls < 3 ? Promise.reject(reason) : pendingRow(60_000);
    };
    const found = detectActiveAlarm({});
    await jest.advanceTimersByTimeAsync(2000);

    await expect(found).resolves.toMatchObject({
      alarmId: ALARM_ID,
      source: ACTIVE_ALARM_SOURCE.PENDING_CHALLENGE,
    });
    expect(calls).toBe(3);
  });
});

describe("detectSnoozedAlarm", () => {
  const MINUTE = 60 * 1000;
  const snoozed = (alarmId: string, inMs: number, extra: object = {}) => ({
    alarmId,
    alarmType: ScheduledAlarmType.FAJR,
    title: "Fajr (snoozed 1x)",
    baseTitle: "Fajr",
    triggerTime: Date.now() + inMs,
    liveActivityId: null,
    snoozeCount: 1,
    ...extra,
  });

  it("finds an alarm waiting out its snooze", async () => {
    const alarm = snoozed(ALARM_ID, 5 * MINUTE);
    expect(await detectSnoozedAlarm({ [ALARM_ID]: alarm })).toEqual(alarm);
  });

  it("shows the snooze that rings first", async () => {
    const later = snoozed(ALARM_ID, 9 * MINUTE);
    const first = snoozed(OTHER_ID, 4 * MINUTE);
    expect(await detectSnoozedAlarm({ [ALARM_ID]: later, [OTHER_ID]: first })).toEqual(first);
  });

  it.each([
    ["an alarm never snoozed", snoozed(ALARM_ID, 5 * MINUTE, { snoozeCount: 0 })],
    ["a snooze whose time has come", snoozed(ALARM_ID, -MINUTE)],
    ["a settings preview", snoozed(ALARM_ID, 5 * MINUTE, { isPreview: true })],
  ])("skips %s", async (_, alarm) => {
    expect(await detectSnoozedAlarm({ [ALARM_ID]: alarm })).toBeNull();
  });

  it("skips a snooze already completed", async () => {
    nativeResults.getCompletedAlarmIds = [ALARM_ID];
    expect(await detectSnoozedAlarm({ [ALARM_ID]: snoozed(ALARM_ID, 5 * MINUTE) })).toBeNull();
  });

  it("skips a quiet's re-ring, which the quiet state shows", async () => {
    const at = Date.now() + 5 * MINUTE;
    const quietId = generateDeterministicUUID(getQuietKey(ScheduledAlarmType.FAJR, new Date(at)));
    const quiet = { ...snoozed(quietId, 5 * MINUTE, { quietUsed: true }), triggerTime: at };
    expect(await detectSnoozedAlarm({ [quietId]: quiet })).toBeNull();
  });
});

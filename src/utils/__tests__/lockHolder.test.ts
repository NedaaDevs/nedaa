import {
  LOCK_HOLD_ACTION,
  LOCK_HOLD_MAX_SECONDS,
  LOCK_HOLD_STATUS,
  type LockHoldAction,
} from "@/constants/DevLockHold";
import {
  createLockHolder,
  describeLockHoldState,
  LockHoldStuckError,
  parseHoldSeconds,
  type LockHoldEnd,
  type LockHoldRunner,
} from "@/utils/lockHolder";

type Deferred = { resolve: (end: LockHoldEnd) => void; reject: (error: Error) => void };

const ELAPSED: LockHoldEnd = { cutShort: false };

// Each runner call parks until the test settles it, as a held lock does.
const parkedRunners = () => {
  const calls: { action: LockHoldAction; seconds: number; settle: Deferred }[] = [];
  const runner =
    (action: LockHoldAction): LockHoldRunner =>
    (seconds) =>
      new Promise<LockHoldEnd>((resolve, reject) => {
        calls.push({ action, seconds, settle: { resolve, reject } });
      });
  return {
    calls,
    runners: {
      [LOCK_HOLD_ACTION.ALARM_DB]: runner(LOCK_HOLD_ACTION.ALARM_DB),
      [LOCK_HOLD_ACTION.PRAYER_DB]: runner(LOCK_HOLD_ACTION.PRAYER_DB),
    },
  };
};

const T0 = new Date(2026, 0, 1, 9, 5, 7).getTime();
const T1 = new Date(2026, 0, 1, 9, 6, 7).getTime();

describe("createLockHolder", () => {
  it("starts idle", () => {
    const { runners } = parkedRunners();
    expect(createLockHolder(runners).getState()).toEqual({ status: LOCK_HOLD_STATUS.IDLE });
  });

  it("goes idle -> holding -> released and runs the chosen action once", async () => {
    const { runners, calls } = parkedRunners();
    const clock = jest.fn().mockReturnValueOnce(T0).mockReturnValueOnce(T1);
    const holder = createLockHolder(runners, clock);

    const held = holder.hold(LOCK_HOLD_ACTION.PRAYER_DB, 60);
    expect(holder.getState()).toEqual({
      status: LOCK_HOLD_STATUS.HOLDING,
      action: LOCK_HOLD_ACTION.PRAYER_DB,
      since: T0,
    });
    expect(calls.map((c) => [c.action, c.seconds])).toEqual([[LOCK_HOLD_ACTION.PRAYER_DB, 60]]);

    calls[0].settle.resolve(ELAPSED);
    await expect(held).resolves.toBe(true);
    expect(holder.getState()).toEqual({
      status: LOCK_HOLD_STATUS.RELEASED,
      action: LOCK_HOLD_ACTION.PRAYER_DB,
      since: T0,
      at: T1,
      error: null,
      stuck: false,
      cutShort: false,
    });
  });

  it("refuses a second hold while one is held, of either action", async () => {
    const { runners, calls } = parkedRunners();
    const holder = createLockHolder(runners, () => T0);

    const first = holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 60);
    await expect(holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 60)).resolves.toBe(false);
    await expect(holder.hold(LOCK_HOLD_ACTION.PRAYER_DB, 60)).resolves.toBe(false);
    expect(calls).toHaveLength(1);
    expect(holder.getState().status).toBe(LOCK_HOLD_STATUS.HOLDING);

    calls[0].settle.resolve(ELAPSED);
    await first;
  });

  it("holds again after a release", async () => {
    const { runners, calls } = parkedRunners();
    const holder = createLockHolder(runners, () => T0);

    const first = holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 5);
    calls[0].settle.resolve(ELAPSED);
    await first;

    void holder.hold(LOCK_HOLD_ACTION.PRAYER_DB, 7);
    expect(holder.getState().status).toBe(LOCK_HOLD_STATUS.HOLDING);
    expect(calls).toHaveLength(2);
  });

  it("releases with the runner's error when the runner fails", async () => {
    const { runners, calls } = parkedRunners();
    const holder = createLockHolder(runners, () => T0);

    const held = holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 60);
    calls[0].settle.reject(new Error("database is locked"));
    await expect(held).resolves.toBe(true);
    expect(holder.getState()).toMatchObject({
      status: LOCK_HOLD_STATUS.RELEASED,
      error: "database is locked",
    });
  });

  it("records a hold cut short whose rollback then failed", async () => {
    const { runners, calls } = parkedRunners();
    const holder = createLockHolder(runners, () => T0);

    const held = holder.hold(LOCK_HOLD_ACTION.PRAYER_DB, 60);
    calls[0].settle.reject(new LockHoldStuckError(new Error("disk I/O error"), { cutShort: true }));
    await held;
    expect(holder.getState()).toMatchObject({ stuck: true, cutShort: true });
  });

  // The open transaction outlives the hold, so a new hold there would lie.
  it("keeps a database whose rollback failed refused until relaunch", async () => {
    const { runners, calls } = parkedRunners();
    const holder = createLockHolder(runners, () => T0);

    const held = holder.hold(LOCK_HOLD_ACTION.PRAYER_DB, 60);
    calls[0].settle.reject(new LockHoldStuckError(new Error("disk I/O error")));
    await expect(held).resolves.toBe(true);
    expect(holder.getState()).toMatchObject({
      status: LOCK_HOLD_STATUS.RELEASED,
      action: LOCK_HOLD_ACTION.PRAYER_DB,
      stuck: true,
    });
    expect(holder.isStuck(LOCK_HOLD_ACTION.PRAYER_DB)).toBe(true);
    expect(holder.isStuck(LOCK_HOLD_ACTION.ALARM_DB)).toBe(false);

    await expect(holder.hold(LOCK_HOLD_ACTION.PRAYER_DB, 60)).resolves.toBe(false);
    expect(calls).toHaveLength(1);

    // The alarm database has its own file and connection.
    void holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 60);
    expect(calls.map((c) => c.action)).toEqual([
      LOCK_HOLD_ACTION.PRAYER_DB,
      LOCK_HOLD_ACTION.ALARM_DB,
    ]);
  });

  it("tells subscribers of each change until they unsubscribe", async () => {
    const { runners, calls } = parkedRunners();
    const holder = createLockHolder(runners, () => T0);
    const seen: string[] = [];
    const unsubscribe = holder.subscribe(() => seen.push(holder.getState().status));

    const held = holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 60);
    calls[0].settle.resolve(ELAPSED);
    await held;
    unsubscribe();
    void holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 60);

    expect(seen).toEqual([LOCK_HOLD_STATUS.HOLDING, LOCK_HOLD_STATUS.RELEASED]);
  });
});

describe("describeLockHoldState", () => {
  it("reads idle, and names the held database with its clock times", () => {
    expect(describeLockHoldState({ status: LOCK_HOLD_STATUS.IDLE })).toBe("idle");
    expect(
      describeLockHoldState({
        status: LOCK_HOLD_STATUS.HOLDING,
        action: LOCK_HOLD_ACTION.ALARM_DB,
        since: T0,
      })
    ).toBe("holding alarm DB since 09:05:07");
    expect(
      describeLockHoldState({
        status: LOCK_HOLD_STATUS.RELEASED,
        action: LOCK_HOLD_ACTION.ALARM_DB,
        since: T0,
        at: T1,
        error: null,
        stuck: false,
        cutShort: false,
      })
    ).toBe("alarm DB released at 09:06:07");
  });

  it("records a hold its runner cut short before suspension", async () => {
    const { runners, calls } = parkedRunners();
    const holder = createLockHolder(runners, () => T0);

    const held = holder.hold(LOCK_HOLD_ACTION.ALARM_DB, 600);
    calls[0].settle.resolve({ cutShort: true });
    await expect(held).resolves.toBe(true);
    expect(holder.getState()).toMatchObject({
      status: LOCK_HOLD_STATUS.RELEASED,
      error: null,
      cutShort: true,
    });
  });

  it("says a hold was released early, before suspension", () => {
    expect(
      describeLockHoldState({
        status: LOCK_HOLD_STATUS.RELEASED,
        action: LOCK_HOLD_ACTION.ALARM_DB,
        since: T0,
        at: T1,
        error: null,
        stuck: false,
        cutShort: true,
      })
    ).toBe("alarm DB released early at 09:06:07, before suspension");
  });

  it("names the error of a hold that was also cut short", () => {
    expect(
      describeLockHoldState({
        status: LOCK_HOLD_STATUS.RELEASED,
        action: LOCK_HOLD_ACTION.ALARM_DB,
        since: T0,
        at: T1,
        error: "disk I/O error",
        stuck: false,
        cutShort: true,
      })
    ).toBe("alarm DB released early at 09:06:07, before suspension (failed: disk I/O error)");
  });

  it("names the error of a failed hold", () => {
    expect(
      describeLockHoldState({
        status: LOCK_HOLD_STATUS.RELEASED,
        action: LOCK_HOLD_ACTION.PRAYER_DB,
        since: T0,
        at: T1,
        error: "database is locked",
        stuck: false,
        cutShort: false,
      })
    ).toBe("prayer DB released at 09:06:07 (failed: database is locked)");
  });

  it("says a database whose rollback failed is still locked", () => {
    expect(
      describeLockHoldState({
        status: LOCK_HOLD_STATUS.RELEASED,
        action: LOCK_HOLD_ACTION.PRAYER_DB,
        since: T0,
        at: T1,
        error: "disk I/O error",
        stuck: true,
        cutShort: false,
      })
    ).toBe(
      "prayer DB still locked: rollback failed at 09:06:07, relaunch the app; " +
        "writes since then are lost"
    );
  });
});

describe("parseHoldSeconds", () => {
  it.each([
    ["60", 60],
    [" 5 ", 5],
    ["1", 1],
  ])("reads %p as %p", (text, seconds) => {
    expect(parseHoldSeconds(text)).toBe(seconds);
  });

  it.each(["", "0", "-3", "1.5", "abc", "12s"])("refuses %p", (text) => {
    expect(parseHoldSeconds(text)).toBeNull();
  });

  it("takes the cap and refuses anything above it", () => {
    expect(parseHoldSeconds(String(LOCK_HOLD_MAX_SECONDS))).toBe(LOCK_HOLD_MAX_SECONDS);
    expect(parseHoldSeconds(String(LOCK_HOLD_MAX_SECONDS + 1))).toBeNull();
  });
});

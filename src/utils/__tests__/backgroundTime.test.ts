import type * as ExpoAlarmModule from "expo-alarm";

const mockLog = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
jest.mock("@/utils/appLogger", () => ({ AppLogger: { create: () => mockLog } }));

const { BACKGROUND_TIME_EXPIRING_EVENT, BACKGROUND_WORK_REFUSED } =
  jest.requireActual<typeof ExpoAlarmModule>("expo-alarm");

// The app's background time comes from expo-alarm; bun copies that module
// into node_modules, so a stale copy may lack the functions.
type Native = Record<string, unknown>;

const loadWith = (native: Native) => {
  jest.resetModules();
  jest.doMock("expo-alarm", () => native);
  return jest.requireActual<typeof import("@/utils/backgroundTime")>("@/utils/backgroundTime");
};

// A current module copy whose native calls the test supplies.
const current = (native: Native): Native => ({
  BACKGROUND_TIME_EXPIRING_EVENT,
  BACKGROUND_WORK_REFUSED,
  ...native,
});

// A native emitter with one fire() for every listener it holds.
const makeEmitter = () => {
  const listeners: (() => void)[] = [];
  return {
    addListener: jest.fn((_name: string, listener: () => void) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    }),
    fire: () => listeners.forEach((listener) => listener()),
  };
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("appBackgroundTime", () => {
  it("gives no background time from a module copy without the functions", () => {
    const { appBackgroundTime } = loadWith({});
    expect(appBackgroundTime.begin("work")).toBeNull();
    expect(() => appBackgroundTime.end(1)).not.toThrow();
    const stop = appBackgroundTime.onExpire(() => {});
    expect(() => stop()).not.toThrow();
  });

  it("begins and ends background time through expo-alarm", () => {
    const native = { beginBackgroundWork: jest.fn(() => 3), endBackgroundWork: jest.fn() };
    const { appBackgroundTime } = loadWith(current(native));
    expect(appBackgroundTime.begin("work")).toBe(3);
    expect(native.beginBackgroundWork).toHaveBeenCalledWith("work");
    appBackgroundTime.end(3);
    expect(native.endBackgroundWork).toHaveBeenCalledWith(3);
  });

  it("refuses work when expo-alarm refuses background time", async () => {
    const native = {
      beginBackgroundWork: jest.fn(() => BACKGROUND_WORK_REFUSED),
      endBackgroundWork: jest.fn(),
    };
    const { withBackgroundTime, BackgroundTimeExpiredError } = loadWith(current(native));
    const work = jest.fn(async () => {});
    await expect(withBackgroundTime("close", work)).rejects.toBeInstanceOf(
      BackgroundTimeExpiredError
    );
    expect(work).not.toHaveBeenCalled();
    expect(native.endBackgroundWork).not.toHaveBeenCalled();
  });

  // Native refuses with 0 whatever the JS copy knows.
  it("refuses work from a module copy without the refusal constant", async () => {
    const native = { beginBackgroundWork: jest.fn(() => 0), endBackgroundWork: jest.fn() };
    const { withBackgroundTime, BackgroundTimeExpiredError } = loadWith(native);
    const work = jest.fn(async () => {});
    await expect(withBackgroundTime("close", work)).rejects.toBeInstanceOf(
      BackgroundTimeExpiredError
    );
    expect(work).not.toHaveBeenCalled();
  });

  it("calls expiry listeners on the native event until they stop", () => {
    const emitter = makeEmitter();
    const { appBackgroundTime } = loadWith(current({ addListener: emitter.addListener }));
    const first = jest.fn();
    const second = jest.fn();
    const stopFirst = appBackgroundTime.onExpire(first);
    appBackgroundTime.onExpire(second);
    expect(emitter.addListener).toHaveBeenCalledTimes(1);
    expect(emitter.addListener).toHaveBeenCalledWith(
      BACKGROUND_TIME_EXPIRING_EVENT,
      expect.any(Function)
    );
    emitter.fire();
    stopFirst();
    emitter.fire();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });

  // Each database stops its own work on expiry; one failure stops no other.
  it("calls every listener when one throws, and logs the throw", () => {
    const emitter = makeEmitter();
    const { appBackgroundTime } = loadWith(current({ addListener: emitter.addListener }));
    const after = jest.fn();
    appBackgroundTime.onExpire(() => {
      throw new Error("listener failed");
    });
    appBackgroundTime.onExpire(after);
    expect(() => emitter.fire()).not.toThrow();
    expect(after).toHaveBeenCalledTimes(1);
    expect(mockLog.e).toHaveBeenCalledTimes(1);
  });

  it("subscribes again after a subscription that threw", () => {
    const emitter = makeEmitter();
    const addListener = jest
      .fn<unknown, [string, () => void]>()
      .mockImplementationOnce(() => {
        throw new Error("no emitter yet");
      })
      .mockImplementation(emitter.addListener);
    const { appBackgroundTime } = loadWith(current({ addListener }));
    expect(() => appBackgroundTime.onExpire(() => {})).toThrow("no emitter yet");
    const listener = jest.fn();
    appBackgroundTime.onExpire(listener);
    emitter.fire();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps each registration of one listener until its own remover runs", () => {
    const emitter = makeEmitter();
    const { appBackgroundTime } = loadWith(current({ addListener: emitter.addListener }));
    const listener = jest.fn();
    const stopFirst = appBackgroundTime.onExpire(listener);
    appBackgroundTime.onExpire(listener);
    stopFirst();
    emitter.fire();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("withBackgroundTime", () => {
  // Records begin, the work and end in the order they happen.
  const makeTime = (events: string[], id: number | null = 5) => ({
    begin: jest.fn(() => {
      events.push("begin");
      return id;
    }),
    end: jest.fn((ended: number) => {
      events.push(`end ${ended}`);
    }),
    onExpire: () => () => {},
  });

  it("refuses the work while background time is running out", async () => {
    const { withBackgroundTime, BACKGROUND_TIME_REFUSED, BackgroundTimeExpiredError } = loadWith(
      current({})
    );
    const work = jest.fn(async () => {});
    const time = { begin: () => BACKGROUND_TIME_REFUSED, end: jest.fn(), onExpire: () => () => {} };
    await expect(withBackgroundTime("close", work, time)).rejects.toBeInstanceOf(
      BackgroundTimeExpiredError
    );
    expect(work).not.toHaveBeenCalled();
    expect(time.end).not.toHaveBeenCalled();
  });

  it("keeps background time until the work settles, failed or not", async () => {
    const { withBackgroundTime } = loadWith(current({}));
    const events: string[] = [];
    const time = makeTime(events);
    const work = async () => {
      await Promise.resolve();
      events.push("work");
      return "closed";
    };
    const failing = async () => {
      await Promise.resolve();
      events.push("failing work");
      throw new Error("boom");
    };
    await expect(withBackgroundTime("close", work, time)).resolves.toBe("closed");
    await expect(withBackgroundTime("close", failing, time)).rejects.toThrow("boom");
    expect(events).toEqual(["begin", "work", "end 5", "begin", "failing work", "end 5"]);
  });

  it("runs the work without background time from a stale module copy", async () => {
    const { withBackgroundTime } = loadWith({});
    const events: string[] = [];
    const time = makeTime(events, null);
    await expect(withBackgroundTime("close", async () => "closed", time)).resolves.toBe("closed");
    expect(time.end).not.toHaveBeenCalled();
  });
});

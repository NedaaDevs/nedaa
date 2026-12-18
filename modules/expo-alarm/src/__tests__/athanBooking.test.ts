type Module = typeof import("../index");
type Subject = Pick<Module, "scheduleAthan" | "ATHAN_REFUSAL">;

const PARAMS = {
  id: "athan_fajr_1",
  triggerDate: new Date("2026-10-27T01:40:00Z"),
  prayerId: "fajr",
  soundName: "makkah_athan1",
  title: "Fajr",
  stopLabel: "Stop",
};

/** The module over `nativeModule`, loaded fresh. */
const loadWith = (nativeModule: Record<string, jest.Mock> | null): Subject => {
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
  jest.resetModules();
});

describe("scheduleAthan", () => {
  it("answers booked when the native player takes it", async () => {
    const { scheduleAthan } = loadWith({ scheduleAthan: jest.fn(() => Promise.resolve(true)) });
    await expect(scheduleAthan(PARAMS)).resolves.toEqual({ booked: true });
  });

  it("reads a native false as the missing exact-alarm permission", async () => {
    const { scheduleAthan, ATHAN_REFUSAL } = loadWith({
      scheduleAthan: jest.fn(() => Promise.resolve(false)),
    });
    await expect(scheduleAthan(PARAMS)).resolves.toEqual({
      booked: false,
      refusal: ATHAN_REFUSAL.NO_EXACT_ALARM,
    });
  });

  it("keeps the native error", async () => {
    const error = Object.assign(new Error("boom"), { code: "ATHAN_SCHEDULE_ERROR" });
    const { scheduleAthan, ATHAN_REFUSAL } = loadWith({
      scheduleAthan: jest.fn(() => Promise.reject(error)),
    });
    await expect(scheduleAthan(PARAMS)).resolves.toEqual({
      booked: false,
      refusal: ATHAN_REFUSAL.NATIVE_ERROR,
      error,
    });
  });

  it("says when the module is not in the build", async () => {
    const { scheduleAthan, ATHAN_REFUSAL } = loadWith(null);
    await expect(scheduleAthan(PARAMS)).resolves.toEqual({
      booked: false,
      refusal: ATHAN_REFUSAL.NO_MODULE,
    });
  });
});

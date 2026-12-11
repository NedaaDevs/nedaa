type NativeWidgetsModule = {
  isPersistentNotificationEnabled: jest.Mock;
  setPersistentNotificationEnabled: jest.Mock;
  isShowTimerEnabled?: jest.Mock;
  setShowTimerEnabled?: jest.Mock;
  isAppLanguageEnabled?: jest.Mock;
  setAppLanguageEnabled?: jest.Mock;
};

const loadSubject = (nativeModule: NativeWidgetsModule | null) => {
  jest.doMock("expo-modules-core", () => ({
    Platform: { OS: "android" },
    requireOptionalNativeModule: () => nativeModule,
  }));

  let subject: typeof import("../index");
  jest.isolateModules(() => {
    subject = jest.requireActual<typeof import("../index")>("../index");
  });
  return subject!;
};

describe("persistent notification widget bindings", () => {
  afterEach(() => {
    jest.dontMock("expo-modules-core");
    jest.resetModules();
  });

  it("reads and writes the native enabled flag", async () => {
    const nativeModule: NativeWidgetsModule = {
      isPersistentNotificationEnabled: jest.fn(() => true),
      setPersistentNotificationEnabled: jest.fn(() => Promise.resolve(true)),
    };
    const subject = loadSubject(nativeModule);

    expect(subject.isPersistentNotificationEnabled()).toBe(true);
    await expect(subject.setPersistentNotificationEnabled(false)).resolves.toBe(true);

    expect(nativeModule.isPersistentNotificationEnabled).toHaveBeenCalledTimes(1);
    expect(nativeModule.setPersistentNotificationEnabled).toHaveBeenCalledWith(false);
  });

  it("passes through a refusal from the native side", async () => {
    const nativeModule: NativeWidgetsModule = {
      isPersistentNotificationEnabled: jest.fn(() => false),
      setPersistentNotificationEnabled: jest.fn(() => Promise.resolve(false)),
    };
    const subject = loadSubject(nativeModule);

    await expect(subject.setPersistentNotificationEnabled(true)).resolves.toBe(false);
  });

  it("silently degrades when the native module is absent", async () => {
    const subject = loadSubject(null);

    expect(subject.isPersistentNotificationEnabled()).toBe(false);
    await expect(subject.setPersistentNotificationEnabled(true)).resolves.toBe(false);
  });
});

describe("Show Timer widget bindings", () => {
  afterEach(() => {
    jest.dontMock("expo-modules-core");
    jest.resetModules();
  });

  it("reads and writes the native value", async () => {
    const nativeModule: NativeWidgetsModule = {
      isPersistentNotificationEnabled: jest.fn(),
      setPersistentNotificationEnabled: jest.fn(),
      isShowTimerEnabled: jest.fn(() => false),
      setShowTimerEnabled: jest.fn(() => Promise.resolve(true)),
    };
    const subject = loadSubject(nativeModule);

    expect(subject.isShowTimerEnabled()).toBe(false);
    await expect(subject.setShowTimerEnabled(true)).resolves.toBe(true);

    expect(nativeModule.setShowTimerEnabled).toHaveBeenCalledWith(true);
  });

  it("reads on when the native module is absent, as the widget defaults to", async () => {
    const subject = loadSubject(null);

    expect(subject.isShowTimerEnabled()).toBe(true);
    await expect(subject.setShowTimerEnabled(false)).resolves.toBe(false);
  });
});

describe("app language widget bindings", () => {
  afterEach(() => {
    jest.dontMock("expo-modules-core");
    jest.resetModules();
  });

  it("reads and writes the native value", async () => {
    const nativeModule: NativeWidgetsModule = {
      isPersistentNotificationEnabled: jest.fn(),
      setPersistentNotificationEnabled: jest.fn(),
      isAppLanguageEnabled: jest.fn(() => true),
      setAppLanguageEnabled: jest.fn(() => Promise.resolve(true)),
    };
    const subject = loadSubject(nativeModule);

    expect(subject.isAppLanguageEnabled()).toBe(true);
    await expect(subject.setAppLanguageEnabled(false)).resolves.toBe(true);

    expect(nativeModule.setAppLanguageEnabled).toHaveBeenCalledWith(false);
  });

  it("reads off when the native module is absent, as the widgets default to", async () => {
    const subject = loadSubject(null);

    expect(subject.isAppLanguageEnabled()).toBe(false);
    await expect(subject.setAppLanguageEnabled(true)).resolves.toBe(false);
  });
});

import { Platform } from "react-native";

type Module = typeof import("../index");
type Subject = Pick<Module, "clearPendingChallenge" | "clearAnyPendingChallenge">;
type OS = typeof Platform.OS;

const OWNER = "alarm-1";

/** The module over a native clear that answers true, on `os`. */
const loadOn = (os: OS) => {
  const native = { clearPendingChallenge: jest.fn(async () => true) };
  jest.doMock("expo-modules-core", () => ({
    ...jest.requireActual("expo-modules-core"),
    requireOptionalNativeModule: () => native,
  }));
  jest.replaceProperty(Platform, "OS", os);
  const loaded: { subject?: Subject } = {};
  jest.isolateModules(() => {
    loaded.subject = jest.requireActual<Subject>("../index");
  });
  if (!loaded.subject) throw new Error("../index did not load");
  return { subject: loaded.subject, native: native.clearPendingChallenge };
};

afterEach(() => {
  jest.dontMock("expo-modules-core");
  jest.restoreAllMocks();
  jest.resetModules();
});

// A clear with no owner acts on any alarm's row, so a call whose owner went
// missing must not reach the native clear.
describe.each<OS>(["ios", "android"])("clearPendingChallenge on %s", (os) => {
  it("sends the owner to the native clear", async () => {
    const { subject, native } = loadOn(os);
    await expect(subject.clearPendingChallenge(OWNER)).resolves.toBe(true);
    expect(native).toHaveBeenCalledWith(OWNER);
  });

  it.each([undefined, null, ""])("refuses %p as the owner", async (owner) => {
    const { subject, native } = loadOn(os);
    // @ts-expect-error: no owner, which the type forbids and a caller can lose.
    await expect(subject.clearPendingChallenge(owner)).resolves.toBe(false);
    expect(native).not.toHaveBeenCalled();
  });

  it("clears any alarm's row only when asked to by name", async () => {
    const { subject, native } = loadOn(os);
    await expect(subject.clearAnyPendingChallenge()).resolves.toBe(true);
    expect(native).toHaveBeenCalledWith();
  });

  it("takes no call without an owner", () => {
    const { subject } = loadOn(os);
    // @ts-expect-error: the owner is required.
    const call = () => subject.clearPendingChallenge();
    expect(call).toBeInstanceOf(Function);
  });
});

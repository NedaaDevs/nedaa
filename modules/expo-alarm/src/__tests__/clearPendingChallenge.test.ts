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
  let subject: Subject | undefined;
  jest.isolateModules(() => {
    subject = jest.requireActual<Subject>("../index");
  });
  return { subject: subject!, native: native.clearPendingChallenge };
};

afterEach(() => {
  jest.dontMock("expo-modules-core");
  jest.restoreAllMocks();
  jest.resetModules();
});

// A clear with no owner acts on any alarm's row, so an owner the caller
// meant to pass and lost must not reach the native clear as none.
describe.each<OS>(["ios", "android"])("clearPendingChallenge on %s", (os) => {
  it("passes the owner to the native clear", async () => {
    const { subject, native } = loadOn(os);
    await expect(subject.clearPendingChallenge(OWNER)).resolves.toBe(true);
    expect(native).toHaveBeenCalledWith(OWNER);
  });

  it.each([undefined, null, ""])("refuses %p as the owner", async (owner) => {
    const { subject, native } = loadOn(os);
    await expect(subject.clearPendingChallenge(owner as unknown as string)).resolves.toBe(false);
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

// Assigned inside the factory: jest.mock is hoisted above the imports, so a const declared
// here would still be in its temporal dead zone when the binding captures the native module.
// eslint-disable-next-line no-var
var mockRead: jest.Mock;

jest.mock("expo-modules-core", () => {
  mockRead = jest.fn();
  return {
    ...jest.requireActual("expo-modules-core"),
    requireOptionalNativeModule: () => ({ readSoundState: () => mockRead() }),
  };
});

// eslint-disable-next-line import/first -- import must follow jest.mock hoisting
import { ExpoDiagnosticsModule } from "../index";

describe("readSoundState", () => {
  it("returns the native reading", () => {
    const reading = { ringer: "silent", doNotDisturb: "off" };
    mockRead.mockReturnValue(reading);

    expect(ExpoDiagnosticsModule.readSoundState()).toEqual(reading);
  });

  // Null means the build has no reader, so a failed read must not return it.
  it("throws when the native read fails", () => {
    mockRead.mockImplementation(() => {
      throw new Error("No context");
    });

    expect(() => ExpoDiagnosticsModule.readSoundState()).toThrow("No context");
  });
});

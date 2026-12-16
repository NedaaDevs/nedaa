jest.mock("expo-modules-core", () => ({
  ...jest.requireActual("expo-modules-core"),
  requireOptionalNativeModule: () => ({ drain: jest.fn() }),
}));

// eslint-disable-next-line import/first -- import must follow jest.mock hoisting
import { ExpoDiagnosticsModule } from "../index";

describe("readSoundState in a build without the reader", () => {
  it("returns null", () => {
    expect(ExpoDiagnosticsModule.readSoundState()).toBeNull();
  });
});

import { Platform } from "react-native";

import { ANDROID_ABI } from "@/enums/quranReader";
import { canRunEngine, ENGINE_ABIS, engineOn } from "@/services/quran-engine/engineSupport";
import { useQuranReaderStore } from "@/stores/quranReader";

const mockDevice: { supportedCpuArchitectures: string[] | null } = {
  supportedCpuArchitectures: null,
};
jest.mock("expo-device", () => ({
  __esModule: true,
  get supportedCpuArchitectures() {
    return mockDevice.supportedCpuArchitectures;
  },
}));

const realOS = Platform.OS;
const onOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
};

afterEach(() => {
  onOS(realOS);
  mockDevice.supportedCpuArchitectures = null;
  useQuranReaderStore.setState({ engineEnabled: true });
});

describe("canRunEngine", () => {
  it.each(ENGINE_ABIS)("runs on an Android %s phone", (abi) => {
    onOS("android");
    mockDevice.supportedCpuArchitectures = [abi, ANDROID_ABI.X86];
    expect(canRunEngine()).toBe(true);
  });

  // The library ships no x86 build; loading it would end the app.
  it("does not run on a 32-bit x86 Android phone", () => {
    onOS("android");
    mockDevice.supportedCpuArchitectures = [ANDROID_ABI.X86];
    expect(canRunEngine()).toBe(false);
  });

  it("decides by the phone's preferred ABI alone", () => {
    onOS("android");
    mockDevice.supportedCpuArchitectures = [ANDROID_ABI.X86, ANDROID_ABI.X86_64];
    expect(canRunEngine()).toBe(false);
  });

  it("does not run when Android reports no ABI", () => {
    onOS("android");
    mockDevice.supportedCpuArchitectures = null;
    expect(canRunEngine()).toBe(false);
  });

  // iOS reports names such as arm64e; every iOS build carries the engine.
  it("runs on iOS whatever the architecture is called", () => {
    onOS("ios");
    mockDevice.supportedCpuArchitectures = ["arm64e"];
    expect(canRunEngine()).toBe(true);
  });
});

describe("engineOn", () => {
  it("follows the reader's choice where the engine runs", () => {
    onOS("ios");
    expect(engineOn()).toBe(true);
    useQuranReaderStore.setState({ engineEnabled: false });
    expect(engineOn()).toBe(false);
  });

  it("stays off where the engine cannot run, whatever the choice", () => {
    onOS("android");
    mockDevice.supportedCpuArchitectures = [ANDROID_ABI.X86];
    expect(engineOn()).toBe(false);
  });
});

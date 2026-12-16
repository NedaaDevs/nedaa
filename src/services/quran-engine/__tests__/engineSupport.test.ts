import { act, renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import { ANDROID_ABI } from "@/enums/quranReader";
import {
  canRunEngine,
  ENGINE_ABIS,
  engineOn,
  useEngineOn,
} from "@/services/quran-engine/engineSupport";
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
    onOS(PlatformType.ANDROID);
    mockDevice.supportedCpuArchitectures = [abi, ANDROID_ABI.X86];
    expect(canRunEngine()).toBe(true);
  });

  // The library ships no x86 build; loading it would end the app.
  it("does not run on a 32-bit x86 Android phone", () => {
    onOS(PlatformType.ANDROID);
    mockDevice.supportedCpuArchitectures = [ANDROID_ABI.X86];
    expect(canRunEngine()).toBe(false);
  });

  it("decides by the phone's preferred ABI alone", () => {
    onOS(PlatformType.ANDROID);
    mockDevice.supportedCpuArchitectures = [ANDROID_ABI.X86, ANDROID_ABI.X86_64];
    expect(canRunEngine()).toBe(false);
  });

  it("does not run when Android reports no ABI", () => {
    onOS(PlatformType.ANDROID);
    mockDevice.supportedCpuArchitectures = null;
    expect(canRunEngine()).toBe(false);
  });

  // iOS reports names such as arm64e; every iOS build carries the engine.
  it("runs on iOS whatever the architecture is called", () => {
    onOS(PlatformType.IOS);
    mockDevice.supportedCpuArchitectures = ["arm64e"];
    expect(canRunEngine()).toBe(true);
  });
});

// Both read one choice and one phone; the hook is the component's way to ask.
describe.each([
  ["engineOn", async () => engineOn()],
  ["useEngineOn", async () => (await renderHook(useEngineOn)).result.current],
])("%s", (_name, isOn) => {
  it.each([true, false])("follows the choice %s where the engine runs", async (engineEnabled) => {
    onOS(PlatformType.IOS);
    useQuranReaderStore.setState({ engineEnabled });
    expect(await isOn()).toBe(engineEnabled);
  });

  it.each([true, false])(
    "stays off with the choice %s where the engine cannot run",
    async (engineEnabled) => {
      onOS(PlatformType.ANDROID);
      mockDevice.supportedCpuArchitectures = [ANDROID_ABI.X86];
      useQuranReaderStore.setState({ engineEnabled });
      expect(await isOn()).toBe(false);
    }
  );
});

describe("useEngineOn", () => {
  it("turns off as the reader picks Classic", async () => {
    onOS(PlatformType.IOS);
    const { result } = await renderHook(useEngineOn);
    expect(result.current).toBe(true);
    await act(() => useQuranReaderStore.setState({ engineEnabled: false }));
    expect(result.current).toBe(false);
  });
});

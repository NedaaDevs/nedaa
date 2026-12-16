import * as Device from "expo-device";
import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import { ANDROID_ABI } from "@/enums/quranReader";
import { useQuranReaderStore } from "@/stores/quranReader";

// The Android ABIs whose engine library ships in the qvp package.
export const ENGINE_ABIS: readonly string[] = [
  ANDROID_ABI.ARM64,
  ANDROID_ABI.ARM32,
  ANDROID_ABI.X86_64,
];

// Whether the engine loads: on Android, the device's preferred ABI, which the
// app runs as since its APK carries every ABI, must be one the library ships.
export const canRunEngine = (): boolean =>
  Platform.OS !== PlatformType.ANDROID ||
  ENGINE_ABIS.includes(Device.supportedCpuArchitectures?.[0] ?? "");

// The engine reads the pages: the reader keeps it on and the phone runs it.
export const engineOn = (): boolean =>
  useQuranReaderStore.getState().engineEnabled && canRunEngine();

/** The same, for a component; it follows the reader's choice. */
export const useEngineOn = (): boolean =>
  useQuranReaderStore((state) => state.engineEnabled) && canRunEngine();

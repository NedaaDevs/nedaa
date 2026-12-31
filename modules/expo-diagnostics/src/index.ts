import { requireOptionalNativeModule } from "expo-modules-core";

import type {
  BackgroundWorkerQueueCounts,
  BackgroundWorkerQueueResult,
  NativeDiagnostic,
  NativeSoundState,
} from "./ExpoDiagnostics.types";

export { NativeDiagnosticKind } from "./ExpoDiagnostics.types";
export type {
  BackgroundWorkerQueueCounts,
  BackgroundWorkerQueueResult,
  NativeDiagnostic,
  NativeSoundState,
} from "./ExpoDiagnostics.types";

const NativeModule = requireOptionalNativeModule<{
  drain(): Promise<NativeDiagnostic[]>;
  ack?(tokens: string[]): Promise<void>;
  setScreen?(screen: string): Promise<void>;
  processId?(): number;
  excludeFromBackup?(path: string): Promise<void>;
  testNativeCrash?(): void;
  testHang?(): void;
  testAnr?(): void;
  testJvmCrash?(): void;
  readBackgroundWorkerQueue?(): Promise<BackgroundWorkerQueueCounts>;
  readSoundState?(): NativeSoundState;
}>("ExpoDiagnostics");

export const ExpoDiagnosticsModule = {
  isAvailable: NativeModule !== null,
  async drain(): Promise<NativeDiagnostic[]> {
    if (!NativeModule) return [];
    return NativeModule.drain();
  },
  // Confirms the drained entries are durably persisted; the native side consumes the
  // underlying records only on ack. Optional-chained: a JS update can reach binaries
  // that predate the ack API.
  async ack(tokens: string[]): Promise<void> {
    await NativeModule?.ack?.(tokens);
  },
  // The route pattern a later crash record names.
  async setScreen(screen: string): Promise<void> {
    await NativeModule?.setScreen?.(screen);
  },
  // Matches a crash's pid to the session that died. 0 where the build has no reader.
  processId(): number {
    return NativeModule?.processId?.() ?? 0;
  },
  // iOS only: Android leaves files out of backup through its manifest rules.
  async excludeFromBackup(path: string): Promise<void> {
    await NativeModule?.excludeFromBackup?.(path);
  },
  // Debug crash triggers — force a real native crash so the drain path can be exercised
  // end-to-end on device. Present on both platforms.
  testNativeCrash(): void {
    NativeModule?.testNativeCrash?.();
  },
  // Main-thread block: MXHangDiagnostic on iOS. No-op on Android.
  testHang(): void {
    NativeModule?.testHang?.();
  },
  // Main-thread block past the ANR timeout: REASON_ANR on Android. No-op on iOS.
  testAnr(): void {
    NativeModule?.testAnr?.();
  },
  // Unhandled Java exception: REASON_CRASH on Android, with the stack supplied by the
  // in-process recorder rather than the platform. No-op on iOS.
  testJvmCrash(): void {
    NativeModule?.testJvmCrash?.();
  },
  // Android-only: iOS schedules background work through BGTaskScheduler, which has no
  // WorkManager queue to read. The absent binding reports "unsupported" rather than a zero
  // count, so a platform that cannot measure is never mistaken for an empty queue.
  async readBackgroundWorkerQueue(): Promise<BackgroundWorkerQueueResult> {
    const read = NativeModule?.readBackgroundWorkerQueue;
    if (!read) return { status: "unsupported" };
    try {
      return { status: "ok", counts: await read() };
    } catch (error) {
      return { status: "error", message: error instanceof Error ? error.message : String(error) };
    }
  },
  // Android-only. Null where the build has no reader, so it never reads as a silent phone.
  readSoundState(): NativeSoundState | null {
    return NativeModule?.readSoundState?.() ?? null;
  },
};

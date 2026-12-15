import { Platform } from "react-native";
import { requireNativeModule, type EventEmitter, type EventSubscription } from "expo-modules-core";

/** iOS: a Control asked for a screen; take it with `takePendingScreen`. */
export const PENDING_SCREEN_EVENT = "onPendingScreen";

type ExpoWidgetEvents = { [PENDING_SCREEN_EVENT]: () => void };

// The native module's methods; each is optional because an older binary may lack it.
type ExpoWidgetNative = {
  reloadPrayerWidgets?: () => void;
  reloadAthkarWidgets?: () => void;
  reloadQadaWidgets?: () => void;
  reloadAllWidgets?: () => void;
  getWidgetLastRenderedAt?: () => number;
  getPlacedWidgetCount?: () => Promise<number>;
  takePendingScreen?: () => string | null;
  addListener?: EventEmitter<ExpoWidgetEvents>["addListener"];
};
type ReloadMethod =
  "reloadPrayerWidgets" | "reloadAthkarWidgets" | "reloadQadaWidgets" | "reloadAllWidgets";

let ExpoWidget: ExpoWidgetNative | null = null;
let loadError: Error | null = null;
if (Platform.OS === "ios") {
  try {
    ExpoWidget = requireNativeModule<ExpoWidgetNative>("ExpoWidget");
  } catch (error) {
    loadError = error instanceof Error ? error : new Error(String(error));
  }
}

// The app logs this; a local module cannot import app code.
export const getWidgetModuleLoadError = (): Error | null => loadError;

// Whether the native reload module is present (false → reloads are no-ops).
export function isWidgetReloadAvailable(): boolean {
  return ExpoWidget != null;
}

type ReloadErrorHandler = (method: string, error: unknown) => void;
let onReloadError: ReloadErrorHandler | null = null;

// The app passes its logger here; the module has none of its own.
export const setWidgetReloadErrorHandler = (handler: ReloadErrorHandler | null): void => {
  onReloadError = handler;
};

// Methods already reported missing, so an older binary logs each one once.
const reportedMissing = new Set<ReloadMethod>();

// A reload is best-effort: an older native binary may lack the method, and a
// failed reload never fails the write that asked for it.
const reload = (method: ReloadMethod): void => {
  if (ExpoWidget == null) return;
  const native = ExpoWidget[method];
  if (native == null) {
    if (reportedMissing.has(method)) return;
    reportedMissing.add(method);
    onReloadError?.(method, new Error(`ExpoWidget.${method} is missing from this build`));
    return;
  }
  try {
    native();
  } catch (error) {
    // The widget picks the change up at its next timeline entry.
    onReloadError?.(method, error);
  }
};

export function reloadPrayerWidgets(): void {
  reload("reloadPrayerWidgets");
}

// Athkar and Qada widgets read the database directly; the app asks for a reload
// after it writes, so the widget does not wait for its next timeline entry.
export const reloadAthkarWidgets = (): void => {
  reload("reloadAthkarWidgets");
};

export const reloadQadaWidgets = (): void => {
  reload("reloadQadaWidgets");
};

export function reloadAllWidgets(): void {
  reload("reloadAllWidgets");
}

// 0 when the module is absent or no widget has rendered yet.
export const getWidgetLastRenderedAt = (): number => ExpoWidget?.getWidgetLastRenderedAt?.() ?? 0;

export const getPlacedWidgetCount = async (): Promise<number> => {
  const count = ExpoWidget?.getPlacedWidgetCount;
  if (count == null) return 0;
  return count();
};

// The screen a Control asked for, once: the next call returns null.
export const takePendingScreen = (): string | null => ExpoWidget?.takePendingScreen?.() ?? null;

// Calls back each time a Control asks for a screen while the app runs.
export const addPendingScreenListener = (listener: () => void): EventSubscription =>
  ExpoWidget?.addListener?.(PENDING_SCREEN_EVENT, listener) ?? { remove: () => {} };
